const { S3Client, PutObjectCommand } = require("@aws-sdk/client-s3");
const multer = require("multer");
const path = require("path");
require("dotenv").config();
const express = require("express");
const cors = require("cors");
const { Pool } = require("pg");
const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");
const crypto = require("crypto");
const nodemailer = require("nodemailer");
const app = express();
const analyticsRoutes = require('./routes/analytics');

// ✅ DEFINE corsOptions FIRST
const corsOptions = {
  origin: function (origin, callback) {
    if (!origin) return callback(null, true);

    if (
      origin.includes("kannambalam.com") ||
      origin.includes("cloudfront.net") ||
      origin.includes("amazonaws.com") ||
      origin.startsWith("http://localhost")
    ) {
      return callback(null, true);
    }

    console.error("❌ CORS blocked origin:", origin);
    callback(new Error("Not allowed by CORS"));
  },
  methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"],
  credentials: true,
};

// ✅ THEN USE IT
app.use(cors(corsOptions));
app.use(express.json());
app.use('/api/analytics', analyticsRoutes);
// DB
const pool = new Pool({
  connectionString: process.env.DB_URL,
  ssl: { rejectUnauthorized: false }
});
const s3 = new S3Client({
  region: "ap-south-1",
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
  },
});
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024, // 5 MB
  },
});
console.log("🚀 Running index.js from:", __filename);
app.post(
  "/api/members/:id/photo",
  cors(corsOptions),
  requireAuth,
  upload.single("photo"),
  async (req, res) => {
    try {
      const targetId = Number(req.params.id);

      const allowed = await canEditFamilyMember(pool, req.user, targetId);
      if (!allowed) {
        return res.status(403).json({ error: "Not allowed to update photo" });
      }

      if (!req.file) {
        return res.status(400).json({ error: "No file uploaded" });
      }

      const ext = path.extname(req.file.originalname) || ".jpg";
      const key = `members/${targetId}_${Date.now()}${ext}`;

      await s3.send(
        new PutObjectCommand({
          Bucket: "kannambalam.com",
          Key: key,
          Body: req.file.buffer,
          ContentType: req.file.mimetype,
        })
      );

      const photo_url = `https://s3.ap-south-1.amazonaws.com/${bucket}/${key}`;

      await pool.query(
        "UPDATE kannambalam_family SET photo_url = $1 WHERE id = $2",
        [photoUrl, targetId]
      );

      res.json({ photo_url: photoUrl });
    } catch (err) {
      console.error("S3 upload failed:", err);
      res.status(500).json({ error: "Upload failed" });
    }
  }
);
app.put("/api/members/:id", requireAuth, async (req, res) => {
  try {
    const targetId = Number(req.params.id);

    const allowed = await canEditFamilyMember(pool, req.user, targetId);
    if (!allowed) {
      return res.status(403).json({ error: "You are not allowed to edit this profile" });
    }

    const {
      full_name,
      gender,
      dob,
      phone_no,
      alternate_phone,
      occupation_id,   // ✅ added
      occupation,      // description
      current_loc,
      marital_status,
      facebook_url,
      instagram_url,
      whatsapp_no,
      linkedin_url,
      email,
      blood_group,
      google_map_url,
      wedding_date,
    } = req.body;

    await pool.query(
      `
      UPDATE kannambalam_family SET
        full_name = $1,
        gender = $2,
        dob = $3,
        phone_no = $4,
        alternate_phone = $5,
        occupation_id = $6,
        occupation = $7,
        current_loc = $8,
        marital_status = $9,
        facebook_url = $10,
        instagram_url = $11,
        whatsapp_no = $12,
        linkedin_url = $13,
        email = $14,
        blood_group = $15,
        google_map_url = $16,
        wedding_date = $17
      WHERE id = $18
      `,
      [
        full_name,
        gender,
        dob,
        phone_no,
        alternate_phone,
        occupation_id,
        occupation,
        current_loc,
        marital_status,
        facebook_url,
        instagram_url,
        whatsapp_no,
        linkedin_url,
        email,
        blood_group,
        google_map_url,
        wedding_date,
        targetId,
      ]
    );
	
    res.json({ ok: true });
  } catch (e) {
    console.error("Update member failed", e);
    res.status(500).json({ error: "Update failed" });
  }
});
app.get("/api/members/search", requireAuth, async (req, res) => { 
  try {
    const {
      q,
      generation,
      is_alive,
      gender,
      birth_star_id,
      malayalam_month_id,
      blood_group,
      occupation_id,
    } = req.query;

    const params = [];
    let i = 1;

    let sql = `
      SELECT 
        M.id,
        M.full_name,
        M.gender,
        M.generation,
        M.is_alive,
        M.photo_url
      FROM kannambalam_family M
      WHERE 1=1
    `;

    if (q) {
      sql += ` AND LOWER(M.full_name) LIKE LOWER($${i++})`;
      params.push(`%${q}%`);
    }

    if (generation) {
      sql += ` AND M.generation = $${i++}`;
      params.push(generation);
    }

    if (is_alive !== undefined) {
      sql += ` AND M.is_alive = $${i++}`;
      params.push(is_alive === "true");
    }

    if (gender) {
      sql += ` AND M.gender = $${i++}`;
      params.push(gender);
    }

    if (birth_star_id) {
      sql += ` AND M.birth_star_id = $${i++}`;
      params.push(birth_star_id);
    }

    if (malayalam_month_id) {
      sql += ` AND M.malayalam_month_id = $${i++}`;
      params.push(malayalam_month_id);
    }

    if (blood_group) {
      sql += ` AND M.blood_group = $${i++}`;
      params.push(blood_group);
    }

    if (occupation_id) {
      sql += ` AND M.occupation_id = $${i++}`;
      params.push(occupation_id);
    }

    sql += ` ORDER BY M.generation, M.full_name LIMIT 300`;

    const { rows } = await pool.query(sql, params);
    res.json(rows);
  } catch (e) {
    console.error("search api error", e);
    res.status(500).json({ error: "Search failed" });
  }
});

app.get("/api/members/:id", requireAuth, async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (isNaN(id)) return res.status(400).json({ error: "Invalid id" });

    const { rows } = await pool.query(
      `
      SELECT
        k.id,
        k.full_name,
        k.gender,
        k.dob,
        k.dod,
        k.phone_no,
        k.alternate_phone,
        k.occupation_id,        -- ✅ added
        k.occupation,
        k.current_loc,
        k.marital_status,
        k.facebook_url,
        k.instagram_url,
        k.whatsapp_no,
        k.linkedin_url,
        k.email,
        k.blood_group,
        k.google_map_url,
        k.wedding_date,
        k.generation,
        k.is_alive,
        k.photo_url,
        k.member_id,
        b.name_ml AS birth_star_ml,
        m.name_ml AS malayalam_month_ml,
        k.father_id,
        k.mother_id,
        k.spouse_id
      FROM kannambalam_family k
      LEFT JOIN birth_star b ON b.id = k.birth_star_id
      LEFT JOIN malayalam_month m ON m.id = k.malayalam_month_id
      WHERE k.id = $1
      `,
      [id]
    );

    if (!rows[0]) return res.status(404).json({ error: "Member not found" });

    res.json(rows[0]);
  } catch (e) {
    console.error("get member failed", e);
    res.status(500).json({ error: "Failed to fetch member" });
  }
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
	try{
  const info = await mailTransporter.sendMail({
    from: '"Kannambalam Family Tree" <noreply@kannambalam.com>',
    to,
    subject,
    text: message,
    html: `<p>${message.replace(/\n/g, "<br>")}</p>`,
    replyTo: "support@kannambalam.com",
  });
  console.log("Email sent:", info.messageId, "to:", to);
 } catch (err) {
    console.error("❌ Email failed:", to, err);
    throw err;
  }
}
async function notifyAllAdmins(subject, message) {
  const { rows } = await pool.query(
    `SELECT email FROM app_users WHERE role = 'admin' AND email IS NOT NULL`
  );
  const emails = rows.map(r => r.email).filter(Boolean);
  if (!emails.length) {
    console.warn("No admin emails found");
    return;
  }	
  await sendEmailViaZeptoMail(emails.join(","), subject, message);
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
  if (!full_name || !password || !email || !family_person_id || isNaN(Number(family_person_id))) {
  return res.status(400).json({ error: "Missing required registration fields" });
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
    await notifyAllAdmins(
  "New user registration pending – Kannambalam",
  `${full_name} has registered and is awaiting approval.`
);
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
		u.family_person_id, 
		f.member_id,
		f.father_id,
		f.mother_id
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
  {
    id: user.id,
    role: user.role,
    full_name: user.full_name,
    family_person_id: user.family_person_id || null,   // 👈 ADD THIS
  },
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
		family_person_id: user.family_person_id,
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
      ) AND f.is_alive=true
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
  if (!email && !phone_no) {
    return res.status(400).json({ error: "Email or phone required" });
  }
  try {
    const loginValue = email || phone_no;
    const { rows } = await pool.query(
      `SELECT id, full_name, email FROM app_users WHERE email = $1 OR phone_no = $1`,
      [loginValue]
    );
    if (!rows[0]) return res.json({ success: true }); // don't leak user existence
    const user = rows[0];
    const token = crypto.randomBytes(32).toString("hex");
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hour
    const recent = await pool.query(
      `SELECT 1 FROM app_password_resets 
       WHERE user_id = $1 AND created_at > now() - interval '60 seconds'`,
      [user.id]
    );
    if (recent.rowCount > 0) {
      return res.json({ success: true });
    }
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
async function canEditFamilyMember(pool, loggedInUser, targetFamilyId) {
  if (!loggedInUser) return false;

  // Admin can edit anyone
  if (loggedInUser.role === "admin") return true;

  const myFamilyId = Number(loggedInUser.family_person_id);
  if (!myFamilyId || !targetFamilyId) return false;

  // Load ME
  const meRes = await pool.query(
    `SELECT id, father_id, mother_id, spouse_id FROM kannambalam_family WHERE id = $1`,
    [myFamilyId]
  );
  const me = meRes.rows[0];
  if (!me) return false;

  // Load TARGET
  const targetRes = await pool.query(
    `SELECT id, father_id, mother_id, spouse_id FROM kannambalam_family WHERE id = $1`,
    [targetFamilyId]
  );
  const target = targetRes.rows[0];
  if (!target) return false;

  const allowed =
    // self
    target.id === myFamilyId ||

    // spouse
    target.id === me.spouse_id ||
    target.spouse_id === myFamilyId ||

    // parents
    target.id === me.father_id ||
    target.id === me.mother_id ||

    // children
    target.father_id === myFamilyId ||
    target.mother_id === myFamilyId;

  console.log("PERMISSION CHECK", {
    me: myFamilyId,
    target: targetFamilyId,
    allowed,
  });

  return allowed;
}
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
    `DELETE FROM app_users 
     WHERE id = $1 
     RETURNING email, full_name`,
    [user_id]
  );

  const user = rows[0];

  if (user?.email) {
    await sendNotification({
      type: "email",
      to: user.email,
      subject: "Registration rejected – Kannambalam",
      message: `Hi ${user.full_name}, your registration was rejected. Reason: ${reason || "Not specified"}`,
    });
  }

  res.json({ success: true, deleted: true });
});
app.get("/api/auth/me", requireAuth, async (req, res) => {
  const { rows } = await pool.query(`
    SELECT 
      u.id,
      u.full_name,
      u.role,
	  u.family_person_id, 
	  f.father_id,
      f.mother_id,
      f.spouse_id,
      f.member_id
    FROM app_users u
    LEFT JOIN kannambalam_family f ON f.id = u.family_person_id
    WHERE u.id = $1
  `, [req.user.id]);

  res.json(rows[0]);
});
app.get("/api/admin/approved-users", requireAuth, requireAdmin, async (req, res) => {
  const { rows } = await pool.query(`
    SELECT 
      u.id,
      u.full_name,
      u.role,
      f.member_id
    FROM app_users u
    LEFT JOIN kannambalam_family f ON f.id = u.family_person_id
    WHERE u.is_approved = true
    ORDER BY f.member_id
  `);
  res.json(rows);
});
app.get("/api/admin/registered-users", requireAuth, requireAdmin, async (req, res) => {
  const { rows } = await pool.query(`
    SELECT 
      u.id,
      u.full_name,
      u.email,
      u.phone_no,
      f.member_id
    FROM app_users u
    LEFT JOIN kannambalam_family f ON f.id = u.family_person_id
    WHERE u.is_approved = true
    ORDER BY u.full_name
  `);
  res.json(rows);
});
console.log("📌 Registering /api/family/print-tree route");
app.get("/api/test-alive", (req, res) => {
  res.json({ ok: true });
});
app.get("/api/family/print-tree", async (req, res) => {
  try {
    const { rows } = await pool.query(`
      SELECT
        id,
        full_name,
        gender,
        generation,
        father_id,
        mother_id,
        spouse_id,
        is_alive,
        photo_url,
        member_id,
        dob,
        dod
      FROM kannambalam_family
    `);

    const memberMap = {};
rows.forEach(m => {
  memberMap[m.id] = { ...m };
});

const visited = new Set();
const ordered = [];

function dfs(memberId) {
  if (visited.has(memberId)) return;

  const member = memberMap[memberId];
  if (!member) return;

  visited.add(memberId);

  // 1️⃣ Push member
  ordered.push(member);

  // 2️⃣ Push spouse immediately after
  if (member.spouse_id && memberMap[member.spouse_id]) {
    const spouse = memberMap[member.spouse_id];

    if (!visited.has(spouse.id)) {
      visited.add(spouse.id);
      ordered.push(spouse);
    }
  }

  // 3️⃣ Get children from BOTH parents
  const children = rows.filter(
    c => c.father_id === member.id || c.mother_id === member.id
  );

  // 4️⃣ Sort children by DOB (or id fallback)
  children.sort((a, b) => {
    if (a.dob && b.dob) {
      return new Date(a.dob) - new Date(b.dob);
    }
    return a.id - b.id;
  });

  // 5️⃣ DFS children
  children.forEach(child => {
    dfs(child.id);
  });
}

// 6️⃣ Find roots (no parents)
const roots = rows.filter(
  m => !m.father_id && !m.mother_id
);

// Optional: sort roots
roots.sort((a, b) => a.id - b.id);

// 7️⃣ Start traversal
roots.forEach(root => {
  dfs(root.id);
});
    res.json(ordered);

  } catch (e) {
    console.error("full tree error", e);
    res.status(500).json({ error: "Failed to load full tree" });
  }
});
app.get("/api/masters/occupations", async (req, res) => {
  try {
    const { rows } = await pool.query(`
      SELECT id, name 
      FROM occupation_master 
      ORDER BY name
    `);
    res.json(rows);
  } catch (e) {
    console.error("❌ occupation master error", e);
    res.status(500).json({ error: "Failed to load occupations" });
  }
});
app.get("/api/masters/blood-groups", async (req, res) => {
  const { rows } = await pool.query(`
    SELECT blood_group_id AS id, blood_group AS name
    FROM blood_group
    ORDER BY blood_group
  `);
  res.json(rows);
});
// ⭐ Birth Stars
app.get("/api/masters/birth-stars", async (req, res) => {
  try {
    const { rows } = await pool.query(
      "SELECT id, name_en, name_ml FROM birth_star ORDER BY id"
    );
    res.json(rows);
  } catch (e) {
    console.error("birth-stars failed", e);
    res.status(500).json({ error: "Failed to load birth stars" });
  }
});

// 🗓️ Malayalam Months
app.get("/api/masters/malayalam-months", async (req, res) => {
  try {
    const { rows } = await pool.query(
      "SELECT id, name_en, name_ml FROM malayalam_month ORDER BY id"
    );
    res.json(rows);
  } catch (e) {
    console.error("malayalam-months failed", e);
    res.status(500).json({ error: "Failed to load malayalam months" });
  }
});
app.get("/api/members/:targetId/lineage", requireAuth, async (req, res) => {
  try {
    const targetId = parseInt(req.params.targetId);
    const myId = req.user.family_person_id; // from JWT

    if (!targetId) {
      return res.status(400).json({ error: "Invalid targetId" });
    }

    // Fetch all members (minimal fields only)
    const result = await pool.query(`
      SELECT id, full_name, father_id, mother_id, spouse_id,gender
      FROM kannambalam_family
    `);

    const members = result.rows;

    // Build quick lookup map
    const memberMap = {};
    members.forEach(m => {
      memberMap[m.id] = m;
    });

    // Build graph
    const graph = {};
    members.forEach(m => {
      graph[m.id] = new Set();

      if (m.father_id) graph[m.id].add(m.father_id);
      if (m.mother_id) graph[m.id].add(m.mother_id);
      if (m.spouse_id) graph[m.id].add(m.spouse_id);
    });

    // Add children connections
    members.forEach(child => {
      if (child.father_id)
        graph[child.father_id]?.add(child.id);
      if (child.mother_id)
        graph[child.mother_id]?.add(child.id);
    });

    // BFS
    const queue = [[myId]];
    const visited = new Set();

    let finalPath = null;

    while (queue.length) {
      const path = queue.shift();
      const node = path[path.length - 1];

      if (node === targetId) {
        finalPath = path;
        break;
      }

      if (!visited.has(node)) {
        visited.add(node);

        graph[node]?.forEach(neighbor => {
          queue.push([...path, neighbor]);
        });
      }
    }

    if (!finalPath) {
      return res.json({ lineage: null });
    }

    // Convert to structured response
    const lineage = [];

for (let i = 0; i < finalPath.length; i++) {
  const id = finalPath[i];
  const person = memberMap[id];

  lineage.push({
    id,
    name: id === myId ? "You" : person?.full_name || ""
  });

  // relation from previous → current
  if (i > 0) {
    const prevPerson = memberMap[finalPath[i - 1]];
    const relation = getRelation(prevPerson, person);

    lineage.splice(lineage.length - 1, 0, {
      relation
    });
  }
}

    res.json({ lineage });

  } catch (err) {
    console.error("Lineage error:", err);
    res.status(500).json({ error: "Server error" });
  }
});
function normalizeGender(g) {
  if (!g) return "";
  return g.toString().toLowerCase();
}

function getRelation(prev, current) {
  if (!prev || !current) return "";

  const gender = normalizeGender(current.gender);

  // Parent
  if (prev.father_id === current.id)
    return "Father";

  if (prev.mother_id === current.id)
    return "Mother";

  // Child
  if (current.father_id === prev.id || current.mother_id === prev.id)
    return gender.startsWith("m") ? "Son" : "Daughter";

  // Spouse
  if (prev.spouse_id === current.id)
    return gender.startsWith("m") ? "Husband" : "Wife";

  // Sibling
  if (
    prev.father_id &&
    prev.father_id === current.father_id &&
    prev.id !== current.id
  )
    return gender.startsWith("m") ? "Brother" : "Sister";

  return "Relative";
}

const PORT = process.env.PORT || 3333;
app.listen(PORT, "0.0.0.0", () => {
  console.log("Minimal API running on port " + PORT);
});
