require("dotenv").config();
const express = require("express");
const cors = require("cors");
const { Pool } = require("pg");
const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");
const crypto = require("crypto");
const nodemailer = require("nodemailer");
const app = express();

const corsOptions = {
  origin: function (origin, callback) {
    // allow requests with no origin (like curl, mobile apps)
    if (!origin) return callback(null, true);

    const allowed = [
      "https://kannambalam.com",
      "https://www.kannambalam.com",
      "http://localhost:5173",   // dev (optional)
      "http://localhost:3000",   // dev (optional)
    ];

    if (allowed.includes(origin)) {
      callback(null, true);
    } else {
      callback(new Error("Not allowed by CORS"));
    }
  },
  methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"],
  credentials: true,
};

app.use(cors(corsOptions));



// Body parser
app.use(express.json());

// DB
const pool = new Pool({
  connectionString: process.env.DB_URL,
  ssl: { rejectUnauthorized: false }
});


// JWT middleware
function requireAuth(req, res, next) {
  const auth = req.headers.authorization;
  if (!auth?.startsWith("Bearer ")) {
    return res.status(401).json({ error: "Not authenticated" });
  }

  try {
    const token = auth.split(" ")[1];
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    req.user = payload;
    next();
  } catch (e) {
    return res.status(401).json({ error: "Invalid token" });
  }
}

function requireAdmin(req, res, next) {
  if (req.user?.role !== "admin") {
    return res.status(403).json({ error: "Admin only" });
  }
  next();
}

// Notifications (email now, sms/whatsapp pluggable)
async function sendNotification({ type, to, subject, message }) {
  if (type === "email") {
    return sendEmailViaZeptoMail(to, subject, message);
  }
  if (type === "sms") {
    console.log("SMS not configured yet:", to, message);
  }
  if (type === "whatsapp") {
    console.log("WhatsApp not configured yet:", to, message);
  }
}

// ZeptoMail hook (stub – plug your existing implementation here)


const mailTransporter = nodemailer.createTransport({
  host: process.env.ZEPTO_HOST,       // smtp.zeptomail.com
  port: 587,
  secure: false,
  auth: {
    user: process.env.ZEPTO_USER,     // emailapikey
    pass: process.env.ZEPTO_PASS,     // your ZeptoMail API key
  },
});

async function sendEmailViaZeptoMail(to, subject, message) {
  const info = await mailTransporter.sendMail({
    from: '"Kannambalam Family Tree" <no-reply@kannambalam.com>',
    to,
    subject,
    text: message,
  });

  console.log("Email sent:", info.messageId);
}






app.get("/", (req, res) => {
  res.send("Kannambalam Family Tree API – minimal running ✅");
});

app.get("/api/family/roots", async (req, res) => {
  try {
    const { id } = req.query;

    let rows;

    if (id) {
      const result = await pool.query(
        `
        SELECT
          p.id, p.full_name, p.nick_name, p.gender, p.dob, p.dod, p.phone_no,
          p.occupation, p.current_loc, p.generation, p.is_alive, p.photo_url, p.member_id,
          s.id AS spouse_id, s.full_name AS spouse_name, s.photo_url AS spouse_photo_url, 
          s.member_id AS spouse_member_id
        FROM kannambalam_family p
        LEFT JOIN kannambalam_family s ON s.id = p.spouse_id
        WHERE p.id = $1
        `,
        [id]
      );
      rows = result.rows;
    } else {
      const result = await pool.query(
        `
        SELECT
          p.id, p.full_name, p.nick_name, p.gender, p.dob, p.dod, p.phone_no,
          p.occupation, p.current_loc, p.generation, p.is_alive, p.photo_url, p.member_id,
          s.id AS spouse_id, s.full_name AS spouse_name, s.photo_url AS spouse_photo_url, 
          s.member_id AS spouse_member_id
        FROM kannambalam_family p
        LEFT JOIN kannambalam_family s ON s.id = p.spouse_id
        WHERE p.is_root = true
        ORDER BY p.order_id NULLS LAST, p.id
        `
      );
      rows = result.rows;
    }

    res.json(rows);
  } catch (e) {
    console.error("roots error", e);
    res.status(500).json({ error: "Failed to fetch roots" });
  }
});

app.get("/api/family/children/:id", async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);

    const { rows } = await pool.query(`
      SELECT 
        c.id, c.full_name, c.gender, c.dob, c.dod, c.phone_no, c.alternate_phone,
        c.occupation, c.current_loc, c.marital_status, c.generation, c.order_id,
        c.is_root, c.is_alive, c.nick_name, c.photo_url, c.birth_star_id, c.malayalam_month_id,
        c.spouse_id, c.father_id, c.mother_id, c.member_id,
        c.facebook_url, c.instagram_url, c.whatsapp_no, c.linkedin_url, c.email, c.blood_group,

        bs.name_en AS birth_star_en,
        bs.name_ml AS birth_star_ml,
        mm.name_en AS malayalam_month_en,
        mm.name_ml AS malayalam_month_ml,

        sp.id              AS spouse_id,
        sp.full_name       AS spouse_full_name,
        sp.gender          AS spouse_gender,
        sp.dob             AS spouse_dob,
        sp.dod             AS spouse_dod,
        sp.phone_no        AS spouse_phone_no,
        sp.alternate_phone AS spouse_alternate_phone,
        sp.occupation      AS spouse_occupation,
        sp.current_loc     AS spouse_current_loc,
        sp.marital_status  AS spouse_marital_status,
        sp.generation      AS spouse_generation,
        sp.is_root         AS spouse_is_root,
        sp.is_alive        AS spouse_is_alive,
        sp.nick_name       AS spouse_nick_name,
        sp.photo_url       AS spouse_photo_url,
        sp.birth_star_id   AS spouse_birth_star_id,
        sp.malayalam_month_id AS spouse_malayalam_month_id,
        sp.father_id       AS spouse_father_id,
        sp.mother_id       AS spouse_mother_id,
        sp.member_id       AS spouse_member_id,
        sp.facebook_url    AS spouse_facebook_url,
        sp.instagram_url   AS spouse_instagram_url,
        sp.whatsapp_no     AS spouse_whatsapp_no,
        sp.linkedin_url    AS spouse_linkedin_url,
        sp.email           AS spouse_email,
        sp.blood_group     AS spouse_blood_group,

        bs2.name_en AS spouse_birth_star_en,
        bs2.name_ml AS spouse_birth_star_ml,
        mm2.name_en AS spouse_malayalam_month_en,
        mm2.name_ml AS spouse_malayalam_month_ml

      FROM kannambalam_family c
      LEFT JOIN kannambalam_family sp ON sp.id = c.spouse_id
      LEFT JOIN birth_star bs ON bs.id = c.birth_star_id
      LEFT JOIN malayalam_month mm ON mm.id = c.malayalam_month_id
      LEFT JOIN birth_star bs2 ON bs2.id = sp.birth_star_id
      LEFT JOIN malayalam_month mm2 ON mm2.id = sp.malayalam_month_id

      WHERE c.father_id = $1 OR c.mother_id = $1
      ORDER BY c.order_id NULLS LAST, c.id
    `, [id]);

    res.json(rows);
  } catch (e) {
    console.error("children api error", e);
    res.status(500).json({ error: "Failed to fetch children" });
  }
});

app.get("/api/family/node/:id", async (req, res) => {
  const id = parseInt(req.params.id, 10);
  const client = await pool.connect();

  try {
    const root = await client.query(`
      SELECT 
        p.id, p.full_name, p.gender, p.dob, p.dod, p.phone_no, p.alternate_phone,
        p.occupation, p.current_loc, p.marital_status, p.generation, p.order_id,
        p.is_root, p.is_alive, p.nick_name, p.photo_url, p.birth_star_id, p.malayalam_month_id,
        p.spouse_id, p.father_id, p.mother_id, p.member_id,
        p.facebook_url, p.instagram_url, p.whatsapp_no, p.linkedin_url, p.email, p.blood_group,

        bs.name_en AS birth_star_en,
        bs.name_ml AS birth_star_ml,
        mm.name_en AS malayalam_month_en,
        mm.name_ml AS malayalam_month_ml,

        s.id              AS spouse_id,
        s.full_name       AS spouse_full_name,
        s.gender          AS spouse_gender,
        s.dob             AS spouse_dob,
        s.dod             AS spouse_dod,
        s.phone_no        AS spouse_phone_no,
        s.alternate_phone AS spouse_alternate_phone,
        s.occupation      AS spouse_occupation,
        s.current_loc     AS spouse_current_loc,
        s.marital_status  AS spouse_marital_status,
        s.generation      AS spouse_generation,
        s.order_id        AS spouse_order_id,
        s.is_root         AS spouse_is_root,
        s.is_alive        AS spouse_is_alive,
        s.nick_name       AS spouse_nick_name,
        s.photo_url       AS spouse_photo_url,
        s.birth_star_id   AS spouse_birth_star_id,
        s.malayalam_month_id AS spouse_malayalam_month_id,
        s.father_id       AS spouse_father_id,
        s.mother_id       AS spouse_mother_id,
        s.member_id       AS spouse_member_id,
        s.facebook_url    AS spouse_facebook_url,
        s.instagram_url   AS spouse_instagram_url,
        s.whatsapp_no     AS spouse_whatsapp_no,
        s.linkedin_url    AS spouse_linkedin_url,
        s.email           AS spouse_email,
        s.blood_group     AS spouse_blood_group,

        bs2.name_en AS spouse_birth_star_en,
        bs2.name_ml AS spouse_birth_star_ml,
        mm2.name_en AS spouse_malayalam_month_en,
        mm2.name_ml AS spouse_malayalam_month_ml

      FROM kannambalam_family p
      LEFT JOIN kannambalam_family s ON s.id = p.spouse_id
      LEFT JOIN birth_star bs ON bs.id = p.birth_star_id
      LEFT JOIN malayalam_month mm ON mm.id = p.malayalam_month_id
      LEFT JOIN birth_star bs2 ON bs2.id = s.birth_star_id
      LEFT JOIN malayalam_month mm2 ON mm2.id = s.malayalam_month_id
      WHERE p.id = $1
    `, [id]);

    const children = await client.query(`
      SELECT 
        c.id, c.full_name, c.gender, c.dob, c.dod, c.phone_no, c.alternate_phone,
        c.occupation, c.current_loc, c.marital_status, c.generation, c.order_id,
        c.is_root, c.is_alive, c.nick_name, c.photo_url, c.birth_star_id, c.malayalam_month_id,
        c.spouse_id, c.father_id, c.mother_id, c.member_id,
        c.facebook_url, c.instagram_url, c.whatsapp_no, c.linkedin_url, c.email, c.blood_group,

        bs.name_en AS birth_star_en,
        bs.name_ml AS birth_star_ml,
        mm.name_en AS malayalam_month_en,
        mm.name_ml AS malayalam_month_ml,

        sp.id              AS spouse_id,
        sp.full_name       AS spouse_full_name,
        sp.gender          AS spouse_gender,
        sp.dob             AS spouse_dob,
        sp.dod             AS spouse_dod,
        sp.phone_no        AS spouse_phone_no,
        sp.alternate_phone AS spouse_alternate_phone,
        sp.occupation      AS spouse_occupation,
        sp.current_loc     AS spouse_current_loc,
        sp.marital_status  AS spouse_marital_status,
        sp.generation      AS spouse_generation,
        sp.is_root         AS spouse_is_root,
        sp.is_alive        AS spouse_is_alive,
        sp.nick_name       AS spouse_nick_name,
        sp.photo_url       AS spouse_photo_url,
        sp.birth_star_id   AS spouse_birth_star_id,
        sp.malayalam_month_id AS spouse_malayalam_month_id,
        sp.father_id       AS spouse_father_id,
        sp.mother_id       AS spouse_mother_id,
        sp.member_id       AS spouse_member_id,
        sp.facebook_url    AS spouse_facebook_url,
        sp.instagram_url   AS spouse_instagram_url,
        sp.whatsapp_no     AS spouse_whatsapp_no,
        sp.linkedin_url    AS spouse_linkedin_url,
        sp.email           AS spouse_email,
        sp.blood_group     AS spouse_blood_group,

        bs2.name_en AS spouse_birth_star_en,
        bs2.name_ml AS spouse_birth_star_ml,
        mm2.name_en AS spouse_malayalam_month_en,
        mm2.name_ml AS spouse_malayalam_month_ml

      FROM kannambalam_family c
      LEFT JOIN kannambalam_family sp ON sp.id = c.spouse_id
      LEFT JOIN birth_star bs ON bs.id = c.birth_star_id
      LEFT JOIN malayalam_month mm ON mm.id = c.malayalam_month_id
      LEFT JOIN birth_star bs2 ON bs2.id = sp.birth_star_id
      LEFT JOIN malayalam_month mm2 ON mm2.id = sp.malayalam_month_id
      WHERE c.father_id = $1 OR c.mother_id = $1
      ORDER BY c.order_id NULLS LAST, c.id
    `, [id]);

    res.json({ root: root.rows[0], children: children.rows });
  } catch (e) {
    console.error("node api error", e);
    res.status(500).json({ error: "Failed to fetch node" });
  } finally {
    client.release();
  }
});

app.post("/api/auth/register", async (req, res) => {
  const { full_name, email, phone_no, whatsapp_no, password, family_person_id } = req.body;

  if (!full_name || !password || !family_person_id || (!email && !phone_no)) {
    return res.status(400).json({ error: "Missing required fields" });
  }

  const client = await pool.connect();
  try {
    const exists = await client.query(
      `SELECT 1 FROM app_users WHERE family_person_id = $1`,
      [family_person_id]
    );
    if (exists.rowCount > 0) {
      return res.status(400).json({ error: "Member already registered" });
    }

    if (email) {
      const e = await client.query(`SELECT 1 FROM app_users WHERE email = $1`, [email]);
      if (e.rowCount > 0) return res.status(400).json({ error: "Email already used" });
    }

    if (phone_no) {
      const p = await client.query(`SELECT 1 FROM app_users WHERE phone_no = $1`, [phone_no]);
      if (p.rowCount > 0) return res.status(400).json({ error: "Phone already used" });
    }

    const hash = await bcrypt.hash(password, 10);

    const { rows } = await client.query(
      `
      INSERT INTO app_users (full_name, email, phone_no, whatsapp_no, password_hash, family_person_id)
      VALUES ($1, $2, $3, $4, $5, $6)
      RETURNING id, full_name, email, phone_no
      `,
      [full_name, email || null, phone_no || null, whatsapp_no || null, hash, family_person_id]
    );

    const user = rows[0];

    if (email) {
      await sendNotification({
        type: "email",
        to: email,
        subject: "Registration received – Kannambalam Family Tree",
        message: `Hi ${full_name}, your registration was received. Waiting for admin approval.`,
      });
    }

    // Admin notification (email now; sms/whatsapp later)
    await sendNotification({
      type: "email",
      to: process.env.ADMIN_EMAIL || "admin@kannambalam.com",
      subject: "New user registration pending",
      message: `${full_name} has registered and is awaiting approval.`,
    });

    res.json({ success: true, message: "Registered. Waiting for admin approval." });
  } catch (e) {
    console.error("register error", e);
    res.status(500).json({ error: "Registration failed" });
  } finally {
    client.release();
  }
});


app.post("/api/auth/login", async (req, res) => {
  try {
    const { login, email, phone_no, password } = req.body;
    const loginValue = login || email || phone_no;

    if (!password || !loginValue) {
      return res.status(400).json({ error: "Missing credentials" });
    }

    const { rows } = await pool.query(
      `
      SELECT 
		u.id, 
		u.full_name, 
		u.email, 
		u.phone_no, 
		u.role, 
		u.is_approved, 
		u.password_hash,
		f.member_id
	FROM app_users u
	LEFT JOIN kannambalam_family f ON f.id = u.family_person_id
	WHERE (u.email = $1 OR u.phone_no = $1)
	LIMIT 1
      `,
      [loginValue]
    );

    if (!rows[0]) {
      return res.status(401).json({ error: "Invalid credentials" });
    }

    const user = rows[0];

    const ok = await bcrypt.compare(password, user.password_hash);
    if (!ok) {
      return res.status(401).json({ error: "Invalid credentials" });
    }

    if (!user.is_approved) {
      return res.status(403).json({ error: "Waiting for admin approval" });
    }

    const token = jwt.sign(
      { id: user.id, role: user.role, full_name: user.full_name },
      process.env.JWT_SECRET,
      { expiresIn: "7d" }
    );

    res.json({
	token,
	user: {
		id: user.id,
		full_name: user.full_name,
		role: user.role,
		member_id: user.member_id,   // 👈 add this
	},
	});

  } catch (e) {
    console.error("login error", e);
    res.status(500).json({ error: "Login failed" });
  }
});


app.get("/api/auth/unregistered-members", async (req, res) => {
  try {
    const { rows } = await pool.query(`
      SELECT 
        f.id AS id,
        f.full_name,
        f.member_id AS member_code
      FROM kannambalam_family f
      WHERE NOT EXISTS (
        SELECT 1 FROM app_users u WHERE u.family_person_id = f.id
      )
      ORDER BY f.full_name
    `);

    res.json(rows);
  } catch (e) {
    console.error("unregistered members error", e);
    res.status(500).json({ error: "Failed to load members" });
  }
});

app.post("/api/auth/forgot-password", async (req, res) => {
  const { email, phone_no } = req.body;
  if (!email && !phone_no) return res.status(400).json({ error: "Email or phone required" });

  try {
    const { rows } = await pool.query(
  `SELECT id, full_name, email FROM app_users WHERE email = $1 OR phone_no = $1`,
  [email || phone_no]
);

    if (!rows[0]) return res.json({ success: true }); // don't leak user existence

    const user = rows[0];
    const token = crypto.randomBytes(32).toString("hex");
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hour

    await pool.query(
      `INSERT INTO app_password_resets (user_id, token, expires_at) VALUES ($1, $2, $3)`,
      [user.id, token, expiresAt]
    );

    if (user.email) {
      await sendNotification({
        type: "email",
        to: user.email,
        subject: "Reset your password – Kannambalam",
        message: `Click to reset: ${process.env.APP_URL}/reset-password?token=${token}`,
      });
    }

    res.json({ success: true });
  } catch (e) {
    console.error("forgot password error", e);
    res.status(500).json({ error: "Failed to send reset link" });
  }
});

app.post("/api/auth/reset-password", async (req, res) => {
  const { token, new_password } = req.body;
  if (!token || !new_password) return res.status(400).json({ error: "Invalid request" });

  const client = await pool.connect();
  try {
    const { rows } = await client.query(
      `
      SELECT id, user_id 
      FROM app_password_resets
      WHERE token = $1 AND used = false AND expires_at > now()
      `,
      [token]
    );
    if (!rows[0]) return res.status(400).json({ error: "Token invalid or expired" });

    const hash = await bcrypt.hash(new_password, 10);

    await client.query(`UPDATE app_users SET password_hash = $1 WHERE id = $2`, [
      hash,
      rows[0].user_id,
    ]);

    await client.query(`UPDATE app_password_resets SET used = true WHERE id = $1`, [rows[0].id]);

    res.json({ success: true });
  } catch (e) {
    console.error("reset password error", e);
    res.status(500).json({ error: "Reset failed" });
  } finally {
    client.release();
  }
});


app.get("/api/admin/pending-users", requireAuth, requireAdmin, async (req, res) => {
  const { rows } = await pool.query(
    `SELECT id, full_name, email, phone_no, eb_created_at FROM app_users WHERE is_approved = false`
  );
  res.json(rows);
});

app.post("/api/admin/approve-user", requireAuth, requireAdmin, async (req, res) => {
  const { user_id } = req.body;

  const { rows } = await pool.query(
    `UPDATE app_users SET is_approved = true, rejection_reason = NULL WHERE id = $1 RETURNING email, full_name`,
    [user_id]
  );

  const user = rows[0];
  if (user?.email) {
    await sendNotification({
      type: "email",
      to: user.email,
      subject: "Registration approved – Kannambalam",
      message: `Hi ${user.full_name}, your registration is approved. You can now login.`,
    });
  }

  res.json({ success: true });
});

app.post("/api/admin/reject-user", requireAuth, requireAdmin, async (req, res) => {
  const { user_id, reason } = req.body;

  const { rows } = await pool.query(
    `UPDATE app_users SET rejection_reason = $2 WHERE id = $1 RETURNING email, full_name`,
    [user_id, reason || "Rejected by admin"]
  );

  const user = rows[0];
  if (user?.email) {
    await sendNotification({
      type: "email",
      to: user.email,
      subject: "Registration rejected – Kannambalam",
      message: `Hi ${user.full_name}, your registration was rejected. Reason: ${reason}`,
    });
  }

  res.json({ success: true });
});

app.get("/api/auth/me", requireAuth, async (req, res) => {

  const { rows } = await pool.query(`
    SELECT 
      u.id,
      u.full_name,
      u.role,
      f.member_id
    FROM app_users u
    LEFT JOIN kannambalam_family f ON f.id = u.family_person_id
    WHERE u.id = $1
  `, [req.user.id]);

  res.json(rows[0]);
});



const PORT = process.env.PORT || 3000;
app.listen(PORT, "0.0.0.0", () => {
  console.log("Minimal API running on port " + PORT);
});
