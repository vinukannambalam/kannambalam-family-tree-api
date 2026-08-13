const express = require('express');
const router = express.Router();
const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DB_URL,
  ssl: { rejectUnauthorized: false }
});

// 🔹 Summary
router.get('/summary', async (req, res) => {
  try {
    const total = await pool.query('SELECT COUNT(*) FROM kannambalam_family');
    const male = await pool.query("SELECT COUNT(*) FROM kannambalam_family WHERE gender='Male'");
    const female = await pool.query("SELECT COUNT(*) FROM kannambalam_family WHERE gender='Female'");
    const deceased = await pool.query("SELECT COUNT(*) FROM kannambalam_family WHERE is_alive = false");

    res.json({
      total: +total.rows[0].count,
      male: +male.rows[0].count,
      female: +female.rows[0].count,
      deceased: +deceased.rows[0].count
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch summary' });
  }
});

// 🔹 Age Distribution (computed, no age column)
router.get('/age-distribution', async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT 
        CASE 
          WHEN age < 10 THEN '0-10'
          WHEN age < 20 THEN '10-20'
          WHEN age < 30 THEN '20-30'
          WHEN age < 40 THEN '30-40'
          WHEN age < 50 THEN '40-50'
          WHEN age < 60 THEN '50-60'
          ELSE '60+'
        END AS age_group,
        COUNT(*) 
      FROM (
        SELECT EXTRACT(YEAR FROM AGE(CURRENT_DATE, dob)) AS age
        FROM kannambalam_family
        WHERE dob IS NOT NULL
      ) t
      GROUP BY age_group
      ORDER BY age_group;
    `);

    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed age distribution' });
  }
});

// 🔹 Gender
router.get('/gender', async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT gender, COUNT(*) 
      FROM kannambalam_family 
      GROUP BY gender
    `);

    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed gender stats' });
  }
});

module.exports = router;