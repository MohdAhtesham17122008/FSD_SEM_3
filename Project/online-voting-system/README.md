# Online Voting System (MongoDB)

## Setup & Run
1. Make sure MongoDB is running locally (`mongodb://127.0.0.1:27017`) or set your MongoDB Atlas connection string in `.env` (`MONGO_URI=...`).
2. Install dependencies (if not already installed):
   ```bash
   npm install
   ```
3. Start the server:
   ```bash
   npm start
   ```
4. Open http://localhost:5000 in your browser.

## Default Admin Login
- **Voter ID:** `ADMIN`
- **Password:** `admin123` (or `ADMIN_PASSWORD` from `.env`)

Use the Admin panel to create an election, add candidates, and add voters. All data is stored in MongoDB.
