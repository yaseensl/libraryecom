const express = require("express");
const router = express.Router();
const bcrypt = require("bcrypt");
const pool = require("../db/pool");
const validPassword = p => typeof p === "string" && p.length >= 8 && Buffer.byteLength(p) <= 72;
const validEmail = e => typeof e === "string" && e.length <= 100 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
function startSession(req, user) {
  return new Promise((resolve, reject) => {
    req.session.regenerate(err => {
      if (err) return reject(err);
      req.session.user = { id: user.user_id, username: user.username, email: user.email };
      req.session.save(err => err ? reject(err) : resolve());
    });
  });
}

// --- REGISTER ---
router.post("/register", async (req, res) => {


  
  const { username, email, password } = req.body || {};

  if (typeof username !== "string" || !username.trim() || username.length > 50 || !validEmail(email) || !validPassword(password)) {

    return res.status(400).json({ error: "Enter valid account details and a password of 8 characters minimum (72 bytes maximum)" });
  }

  try {

    const hashedPassword = await bcrypt.hash(password, 10);

    const result = await pool.query(
      "INSERT INTO users (username, email, password_hash) VALUES ($1, $2, $3) RETURNING user_id, username, email",
      [username, email, hashedPassword]
    );


    await startSession(req, result.rows[0]);

    res.json({ message: "Registered successfully", user: req.session.user });
  } catch (err) {
    if (err.code === "23505") {

      return res.status(400).json({ error: "Username or email already exists" });
    }

    console.error("❌ Registration error:", err);
    res.status(500).json({ error: "Server error" });
  }
});

// --- LOGIN ---
router.post("/login", async (req, res) => {


  
  const { email, password } = req.body || {};

  if (!validEmail(email) || typeof password !== "string" || !password || Buffer.byteLength(password) > 72) {

    return res.status(400).json({ error: "Email and password required" });
  }

  try {

    const result = await pool.query(
      "SELECT user_id, username, email, password_hash FROM users WHERE email = $1",
      [email]
    );


    const user = result.rows[0];
    
    if (!user) {

      return res.status(400).json({ error: "Invalid credentials" });
    }



    const valid = await bcrypt.compare(password, user.password_hash);

    
    if (!valid) {

      return res.status(400).json({ error: "Invalid credentials" });
    }

    await startSession(req, user);

    res.json({ message: "Logged in successfully", user: req.session.user });
  } catch (err) {
    console.error("Login error:", err);
    res.status(500).json({ error: "Server error" });
  }
});

// --- LOGOUT ---
router.post("/logout", (req, res) => {
  req.session.destroy(err => {
    if (err) return res.status(500).json({ error: "Session error" });
    res.clearCookie("connect.sid");
    res.json({ message: "Logged out" });
  });
});

// --- CURRENT USER ---
router.get("/current-user", async (req, res) => {
  res.set("Cache-Control", "no-store");
  if (!req.session.user) return res.json({ user: null });
  try {
    const result = await pool.query(
      "SELECT user_id AS id, username, email, created_at FROM users WHERE user_id = $1",
      [req.session.user.id]
    );
    if (!result.rows[0]) {
      return req.session.destroy(err => {
        if (err) return res.status(500).json({ error: "Session error" });
        res.clearCookie("connect.sid");
        res.json({ user: null });
      });
    }
    res.json({ user: result.rows[0] });
  } catch (err) {
    res.status(500).json({ error: "Unable to load profile" });
  }
});

// --- CHANGE PASSWORD ---
router.post("/change-password", async (req, res) => {
  if (!req.session.user)
    return res.status(401).json({ error: "Not logged in" });

  const { currentPassword, newPassword } = req.body || {};

  if (typeof currentPassword !== "string" || !currentPassword || !validPassword(newPassword))
    return res.status(400).json({ error: "Enter valid account details and a password of 8 characters minimum (72 bytes maximum)" });

  try {
    const result = await pool.query(
      "SELECT password_hash FROM users WHERE user_id = $1",
      [req.session.user.id]
    );
    const user = result.rows[0];

    if (!user) return res.status(404).json({ error: "User not found" });

    const valid = await bcrypt.compare(currentPassword, user.password_hash);
    if (!valid)
      return res.status(400).json({ error: "Current password is incorrect" });

    const hashedNew = await bcrypt.hash(newPassword, 10);
    
    await pool.query("UPDATE users SET password_hash = $1 WHERE user_id = $2", [
      hashedNew,
      req.session.user.id,
    ]);

    res.json({ message: "Password updated successfully" });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Server error" });
  }
});

// --- DELETE ACCOUNT ---
router.delete("/delete-account", async (req, res) => {
  if (!req.session.user)
    return res.status(401).json({ error: "Not logged in" });

  try {
    await pool.query("DELETE FROM users WHERE user_id = $1", [req.session.user.id]);
    req.session.destroy(err => {
    if (err) return res.status(500).json({ error: "Session error" });
    res.clearCookie("connect.sid");
      res.json({ message: "Account deleted successfully" });
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Server error" });
  }
});

module.exports = router;
