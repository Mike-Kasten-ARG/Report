// api/health.js — GET /api/health
// Simple health check endpoint for monitoring and uptime checks

module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  return res.status(200).json({
    status: "ok",
    timestamp: new Date().toISOString(),
  });
};
