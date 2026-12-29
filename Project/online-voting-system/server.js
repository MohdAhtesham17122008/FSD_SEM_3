const express = require('express'), mongoose = require('mongoose'), bcrypt = require('bcryptjs'), jwt = require('jsonwebtoken');
const fs = require('fs'), path = require('path');

// Load .env if present
const envPath = path.join(__dirname, '.env');
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
  }
}

const SECRET = process.env.JWT_SECRET || require('crypto').randomBytes(32).toString('hex');

const User = mongoose.model('User', new mongoose.Schema({ voterId: { type: String, unique: true }, password: String, role: String, voted: Boolean }));
const Election = mongoose.model('Election', new mongoose.Schema({ type: String, title: String, status: String }));
const Candidate = mongoose.model('Candidate', new mongoose.Schema({ name: String, info: String, votes: { type: Number, default: 0 } }));

const app = express();
app.use(express.json());
app.use(express.static(__dirname + '/public'));
const wrap = fn => (req, res) => fn(req, res).catch(e => { console.error(e); res.status(500).json({ error: 'Server error' }); });
const fail = (res, code, error) => res.status(code).json({ error });
const auth = role => (req, res, next) => {
  try { req.user = jwt.verify((req.headers.authorization || '').slice(7), SECRET); } catch { return fail(res, 401, 'Please sign in again'); }
  if (role && req.user.role !== role) return fail(res, 403, 'Not allowed');
  next();
};
const addUser = async (voterId, password, role = 'voter') => User.create({ voterId, password: await bcrypt.hash(password, 10), role, voted: false });

app.post('/api/login', wrap(async (req, res) => {
  const u = await User.findOne({ voterId: String(req.body.voterId || '').toUpperCase() });
  if (!u || !(await bcrypt.compare(String(req.body.password || ''), u.password))) return fail(res, 401, 'Wrong voter ID or password');
  res.json({ token: jwt.sign({ id: u.id, role: u.role }, SECRET, { expiresIn: '1h' }), role: u.role });
}));

app.get('/api/election', auth(), wrap(async (req, res) => {
  const e = await Election.findOne(), me = await User.findById(req.user.id), list = await Candidate.find();
  const voters = req.user.role === 'admin' ? (await User.find({ role: 'voter' })).map(u => ({ voterId: u.voterId, voted: u.voted })) : undefined;
  res.json({ type: e.type, title: e.title, status: e.status, voted: me.voted, voters,
    candidates: list.map(c => ({ id: c.id, name: c.name, info: c.info, votes: e.status === 'closed' ? c.votes : undefined })) });
}));

app.post('/api/vote', auth('voter'), wrap(async (req, res) => {
  if ((await Election.findOne()).status !== 'open') return fail(res, 400, 'Voting is not open');
  const id = req.body.candidateId;
  if (!mongoose.isValidObjectId(id) || !(await Candidate.findById(id))) return fail(res, 400, 'Choose a valid candidate');
  // atomic: two quick requests cannot both pass
  const me = await User.findOneAndUpdate({ _id: req.user.id, voted: false }, { voted: true });
  if (!me) return fail(res, 409, 'You have already voted');
  await Candidate.findByIdAndUpdate(id, { $inc: { votes: 1 } });
  res.json({ ok: true });
}));

// candidates and voters can change only before voting opens
const setupOnly = wrap2 => wrap(async (req, res) => {
  const e = await Election.findOne();
  if (e.status !== 'setup') return fail(res, 400, 'Create an election first. Lists lock once voting opens.');
  await wrap2(req, res, e);
});
app.post('/api/election', auth('admin'), wrap(async (req, res) => {
  const type = String(req.body.type || '').trim(), title = String(req.body.title || '').trim();
  if (!type || !title) return fail(res, 400, 'Choose a type and enter a title');
  const e = await Election.findOne();
  if (e.status === 'open') return fail(res, 400, 'Close the current election first');
  await Candidate.deleteMany({});
  await User.deleteMany({ role: 'voter' });
  Object.assign(e, { type, title, status: 'setup' }); await e.save();
  res.json({ ok: true });
}));
app.post('/api/candidates', auth('admin'), setupOnly(async (req, res) => {
  if (!req.body.name) return fail(res, 400, 'Name is required');
  await Candidate.create({ name: req.body.name, info: req.body.info });
  res.json({ ok: true });
}));
app.post('/api/voters', auth('admin'), setupOnly(async (req, res) => {
  const id = String(req.body.voterId || '').trim().toUpperCase(), pw = String(req.body.password || '');
  if (!id || !pw) return fail(res, 400, 'Voter ID and password are required');
  if (await User.findOne({ voterId: id })) return fail(res, 409, 'Voter ID already exists');
  await addUser(id, pw);
  res.json({ ok: true });
}));
app.post('/api/remove', auth('admin'), setupOnly(async (req, res) => {
  if (req.body.voterId) await User.deleteOne({ voterId: String(req.body.voterId), role: 'voter' });
  else await Candidate.deleteOne({ _id: String(req.body.candidateId) });
  res.json({ ok: true });
}));
app.post('/api/toggle', auth('admin'), wrap(async (req, res) => {
  const e = await Election.findOne();
  if (e.status === 'setup') {
    if ((await Candidate.find()).length < 2 || !(await User.findOne({ role: 'voter' }))) return fail(res, 400, 'Add at least 2 candidates and 1 voter');
    e.status = 'open';
  } else if (e.status === 'open') e.status = 'closed';
  else return fail(res, 400, 'Nothing to open or close');
  await e.save();
  res.json({ ok: true });
}));

(async () => {
  const uri = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/online_voting';
  const port = process.env.PORT || 5000;
  try {
    await mongoose.connect(uri);
    console.log('Connected to MongoDB:', uri.replace(/\/\/([^:]+):([^@]+)@/, '//$1:***@'));
    if (!(await Election.findOne())) await Election.create({ type: '', title: '', status: 'none' });
    if (!(await User.findOne({ voterId: 'ADMIN' }))) await addUser('ADMIN', process.env.ADMIN_PASSWORD || 'admin123', 'admin');
    app.listen(port, () => console.log(`Open http://localhost:${port}`));
  } catch (err) {
    console.error('MongoDB connection failed:', err.message);
    process.exit(1);
  }
})();