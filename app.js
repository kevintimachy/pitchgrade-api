require("dotenv").config();
const express = require("express");
const cors = require("cors");
const connectDB = require("./config/db");
const errorHandler = require("./middleware/errorHandler");

const PORT = process.env.PORT || 8000;

const app = express();

// Connect to DB
connectDB();

// Middleware
app.use(cors());
app.use(express.json());

// Health check
app.get("/", (req, res) => {
    res.json({ message: "PitchGrade API running" });
});

// Routes
app.use("/api/auth", require("./routes/auth.routes"));
app.use("/api/upload", require("./routes/upload.routes"));
app.use("/api/teams", require("./routes/team.routes"));
app.use("/api/invites", require("./routes/invite.routes"));
app.use("/api/users", require("./routes/user.routes"));
app.use("/api/players", require("./routes/player.routes"));
app.use("/api/matches", require("./routes/match.routes"));
app.use("/api/performances", require("./routes/performance.routes"));

// Error handler (must be last in Express v5)
app.use(errorHandler);

app.listen(PORT, () => console.log(`Server running on ${PORT}`));
