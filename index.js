const express = require("express");
const mysql = require("mysql2/promise");
const cors = require("cors");
const path = require("path");

const app = express();

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

// Konfigurasi Database
const dbConfig = {
  host: "localhost",
  user: "root",
  password: "",
  database: "uts_iot",
  port: 3306,
};

const pool = mysql.createPool({
  ...dbConfig,
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
});

// Inisialisasi Database
async function initDatabase() {
  try {
    const connection = await pool.getConnection();

    await connection.query(`
      CREATE TABLE IF NOT EXISTS data_sensor (
        id INT AUTO_INCREMENT PRIMARY KEY,
        suhu FLOAT NOT NULL,
        humidity FLOAT NOT NULL,
        lux FLOAT NOT NULL,
        timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_timestamp (timestamp)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    connection.release();
    console.log("Database berhasil diinisialisasi");
  } catch (error) {
    console.error("Error inisialisasi database:", error.message);
  }
}

// ==================== ROUTES API ====================

// Root endpoint - Redirect ke frontend
app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

// Cek status
app.get("/api/health", async (req, res) => {
  try {
    const [rows] = await pool.query("SELECT 1 as test");
    res.json({
      status: "sehat",
      database: "terhubung",
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    res.status(503).json({
      status: "tidak_sehat",
      database: "terputus",
      error: error.message,
    });
  }
});

// CREATE - Simpan data sensor baru
app.post("/api/sensor/data", async (req, res) => {
  try {
    const { suhu, humidity, lux } = req.body;

    if (suhu === undefined || humidity === undefined || lux === undefined) {
      return res.status(400).json({
        success: false,
        error: "Field yang diperlukan tidak lengkap: suhu, humidity, lux",
      });
    }

    const sensorData = {
      suhu: parseFloat(suhu),
      humidity: parseFloat(humidity),
      lux: parseFloat(lux),
    };

    if (
      isNaN(sensorData.suhu) ||
      isNaN(sensorData.humidity) ||
      isNaN(sensorData.lux)
    ) {
      return res.status(400).json({
        success: false,
        error: "Format data tidak valid: suhu, humidity, lux harus angka",
      });
    }

    const [result] = await pool.query(
      "INSERT INTO data_sensor (suhu, humidity, lux) VALUES (?, ?, ?)",
      [sensorData.suhu, sensorData.humidity, sensorData.lux]
    );

    res.json({
      success: true,
      id: result.insertId,
      message: "Data berhasil disimpan",
      data: sensorData,
    });
  } catch (error) {
    console.error("Error menyimpan data:", error);
    res.status(500).json({
      success: false,
      error: "Error internal server",
    });
  }
});

// READ - Ambil semua data sensor
app.get("/api/sensor/data", async (req, res) => {
  try {
    const limit = parseInt(req.query.limit) || 50;
    const offset = parseInt(req.query.offset) || 0;

    const [rows] = await pool.query(
      `SELECT id, suhu, humidity, lux, timestamp 
       FROM data_sensor 
       ORDER BY timestamp DESC 
       LIMIT ? OFFSET ?`,
      [limit, offset]
    );

    const [countResult] = await pool.query(
      "SELECT COUNT(*) as total FROM data_sensor"
    );
    const total = countResult[0].total;

    res.json({
      success: true,
      data: rows,
      pagination: {
        total: total,
        limit: limit,
        offset: offset,
        hasMore: offset + rows.length < total,
      },
    });
  } catch (error) {
    console.error("Error mengambil data:", error);
    res.status(500).json({
      success: false,
      error: "Error internal server",
    });
  }
});

// READ - Ambil data terbaru
app.get("/api/sensor/data/latest", async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT id, suhu, humidity, lux, timestamp 
       FROM data_sensor 
       ORDER BY timestamp DESC 
       LIMIT 1`
    );

    res.json({
      success: true,
      data: rows[0] || null,
    });
  } catch (error) {
    console.error("Error mengambil data terbaru:", error);
    res.status(500).json({
      success: false,
      error: "Error internal server",
    });
  }
});

// READ - Ambil data ringkasan
app.get("/api/sensor/data/summary", async (req, res) => {
  try {
    const [rows] = await pool.query(`
      SELECT 
        MAX(suhu) as suhu_max,
        MIN(suhu) as suhu_min,
        AVG(suhu) as suhu_avg,
        MAX(humidity) as humidity_max,
        MIN(humidity) as humidity_min,
        AVG(humidity) as humidity_avg,
        MAX(lux) as lux_max,
        MIN(lux) as lux_min,
        AVG(lux) as lux_avg,
        COUNT(*) as total_records
      FROM data_sensor
    `);

    res.json({
      success: true,
      data: rows[0],
    });
  } catch (error) {
    console.error("Error mengambil ringkasan:", error);
    res.status(500).json({
      success: false,
      error: "Error internal server",
    });
  }
});

// READ - Ambil data recent
app.get("/api/sensor/data/recent", async (req, res) => {
  try {
    const limit = parseInt(req.query.limit) || 10;

    const [rows] = await pool.query(
      `SELECT id, suhu, humidity, lux, timestamp 
       FROM data_sensor 
       ORDER BY timestamp DESC 
       LIMIT ?`,
      [limit]
    );

    res.json({
      success: true,
      data: rows,
    });
  } catch (error) {
    console.error("Error mengambil data recent:", error);
    res.status(500).json({
      success: false,
      error: "Error internal server",
    });
  }
});

// Endpoint kompatibilitas untuk MQTT bridge
app.get("/api/sensor/all", async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT * FROM data_sensor ORDER BY timestamp DESC LIMIT 10`
    );
    res.json(rows);
  } catch (error) {
    console.error("Error mengambil semua data:", error);
    res.status(500).json({ error: "Error internal server" });
  }
});

app.get("/api/sensor/summary", async (req, res) => {
  try {
    const [rows] = await pool.query(`
      SELECT 
        MAX(suhu) as suhumax,
        MIN(suhu) as suhumin,
        AVG(suhu) as suhurata
      FROM data_sensor
    `);
    res.json(rows[0]);
  } catch (error) {
    console.error("Error mengambil summary:", error);
    res.status(500).json({ error: "Error internal server" });
  }
});

// Handle 404 untuk API routes
app.use("/api/*", (req, res) => {
  res.status(404).json({
    success: false,
    error: `API endpoint tidak ditemukan: ${req.method} ${req.originalUrl}`,
  });
});

// Serve frontend untuk semua route lainnya
app.get("*", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

// ==================== START SERVER ====================

const PORT = process.env.PORT || 3001;

async function startServer() {
  try {
    const connection = await pool.getConnection();
    console.log("Terhubung ke database MySQL");
    connection.release();

    await initDatabase();

    app.listen(PORT, () => {
      console.log("=".repeat(50));
      console.log("IoT Sensor Backend + Frontend Dimulai");
      console.log("=".repeat(50));
      console.log("Frontend: http://localhost:" + PORT);
      console.log("API Base: http://localhost:" + PORT + "/api");
      console.log("Status: http://localhost:" + PORT + "/api/health");
      console.log("=".repeat(50));
    });
  } catch (error) {
    console.error("Gagal memulai server:", error.message);
    process.exit(1);
  }
}

process.on("SIGINT", async () => {
  console.log("\nMenghentikan server...");
  await pool.end();
  process.exit(0);
});

startServer();
