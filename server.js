require("dotenv").config();

const express = require("express");
const path = require("path");
const session = require("express-session");

const app = express();
const port = Number(process.env.PORT || 3000);
const secret = process.env.SESSION_SECRET;
if (!secret || secret.length < 32 || secret === "session_secret_here" || secret.startsWith("replace_with_")) {
  throw new Error("Set SESSION_SECRET to a random value of at least 32 characters");
}
if (process.env.NODE_ENV === "production") app.set("trust proxy", 1);
app.disable("x-powered-by");

// ---- Middleware ----
app.use(express.json({ limit: "32kb" }));
app.use(express.urlencoded({ extended: false, limit: "32kb" }));

app.use(
  session({
    secret,
    cookie: {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: 1000 * 60 * 60 * 8
    },
    resave: false,
    saveUninitialized: false,
  })
);

// ---- Serve public folder ----
app.use(express.static(path.join(__dirname, "public")));

// ---- Database pool ----
const pool = require("./db/pool");

// ---- Mount router files ----
const authRouter = require("./routes/auth");
const cartRouter = require("./routes/cart");
const checkoutRouter = require("./routes/checkout");

app.use("/auth", authRouter);
app.use("/cart", cartRouter);
app.use("/checkout", checkoutRouter);

// ---- Books routes ----
app.get("/books", async (req, res) => {
  try {
    const result = await pool.query("SELECT * FROM books ORDER BY book_id");
    console.log(`✅ Fetched ${result.rows.length} books from database`);
    res.json(result.rows);
  } catch (error) {
    console.error("❌ Error fetching books:", error.message);
    res.status(500).json({ error: "Failed to fetch books" });
  }
});

app.get("/books/:id", async (req, res) => {
  try {
    const { id } = req.params;
    if (!/^\d+$/.test(id) || Number(id) < 1 || Number(id) > 2147483647) {
      return res.status(400).json({ error: "Invalid book ID" });
    }
    const result = await pool.query("SELECT * FROM books WHERE book_id = $1", [id]);
    
    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Book not found" });
    }
    
    res.json(result.rows[0]);
  } catch (error) {
    console.error("❌ Error fetching book:", error.message);
    res.status(500).json({ error: "Failed to fetch book" });
  }
});

// ---- Testing DB route ----
app.get("/test-db", async (req, res) => {
  try {
    const result = await pool.query("SELECT NOW()");
    res.send(`Database connected! Current time: ${result.rows[0].now}`);
  } catch (err) {
    console.error(err);
    res.status(500).send("Database connection error");
  }
});

// ---- Start Server ----
app.listen(port, () => {
  console.log("=".repeat(50));
  console.log("🚀 Library() Server Started");
  console.log("=".repeat(50));
  console.log(`📍 Server: http://127.0.0.1:${port}`);
  console.log(`💾 Database: ${process.env.DB_NAME}`);
  console.log("=".repeat(50));
});
