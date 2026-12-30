const express = require("express");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { MongoClient } = require("mongodb");

const app = express();
const PORT = process.env.PORT || 3000;
const DB_FILE = path.join(__dirname, "db.json");

app.use(express.json({ limit: "6mb" }));
app.use(express.static(path.join(__dirname, "public")));

let currentOtp = null;
const validTokens = new Set();

let mongoReady = false;
let settingsCol = null;
let productsCol = null;
let leadsCol = null;

function normalizeDigits(phone) {
  return String(phone || "").replace(/\D/g, "").slice(-10);
}

function titleCaseCity(city) {
  return String(city || "")
    .trim()
    .toLowerCase()
    .replace(/\b\w/g, c => c.toUpperCase()) || "Patna";
}

function getSeedData() {
  return {
    dealer: {
      name: "Aman Kumar Singh",
      phone: "+91 9876543210",
      whatsapp: "919876543210",
      email: "amankumarsingh19844@gmail.com",
      city: "Patna",
      photo: "",
      pin: "1234"
    },
    products: [
      {
        id: "p1",
        title: "iPhone 13 (128GB, Midnight)",
        category: "Mobiles",
        condition: "Like New",
        city: "Patna",
        desc: "91% battery health, box and original cable included.",
        image: "https://images.unsplash.com/photo-1632661674596-df8be070a5c5?auto=format&fit=crop&w=600&q=80",
        sellerMinPrice: 30000,
        sellerName: "Rahul Kumar",
        sellerPhone: "9876500001",
        decidedValue: 38000,
        discountPercent: 10,
        finalPrice: 34200,
        status: "approved",
        createdAt: new Date().toISOString()
      },
      {
        id: "p2",
        title: "Honda Activa 6G (2023)",
        category: "Vehicles",
        condition: "Good",
        city: "Patna",
        desc: "Single owner, 8,500 km driven, all papers complete.",
        image: "https://images.unsplash.com/photo-1558981403-c5f9899a28bc?auto=format&fit=crop&w=600&q=80",
        sellerMinPrice: 52000,
        sellerName: "Suman Jha",
        sellerPhone: "9876500002",
        decidedValue: 64000,
        discountPercent: 8,
        finalPrice: 58880,
        status: "approved",
        createdAt: new Date().toISOString()
      },
      {
        id: "p3",
        title: "Dell Inspiron 15 Laptop (i5, 16GB)",
        category: "Electronics",
        condition: "Like New",
        city: "Siwan",
        desc: "1 year old, SSD 512GB, charger & bag included.",
        image: "https://images.unsplash.com/photo-1496181133206-80ce9b88a853?auto=format&fit=crop&w=600&q=80",
        sellerMinPrice: 28000,
        sellerName: "Vikash Tiwari",
        sellerPhone: "9876500003",
        decidedValue: 35000,
        discountPercent: 10,
        finalPrice: 31500,
        status: "approved",
        createdAt: new Date().toISOString()
      },
      {
        id: "p4",
        title: "Wooden Study Table & Chair",
        category: "Furniture",
        condition: "Like New",
        city: "Siwan",
        desc: "Solid sheesham wood, 6 months used.",
        image: "https://images.unsplash.com/photo-1518455027359-f3f8164ba6bd?auto=format&fit=crop&w=600&q=80",
        sellerMinPrice: 4500,
        sellerName: "Neha Singh",
        sellerPhone: "9876500004",
        decidedValue: 6500,
        discountPercent: 15,
        finalPrice: 5525,
        status: "approved",
        createdAt: new Date().toISOString()
      },
      {
        id: "p5",
        title: "LG Double Door Refrigerator (260L)",
        category: "Electronics",
        condition: "Good",
        city: "Greater Noida",
        desc: "Frost free, 3-star inverter, clean condition.",
        image: "https://images.unsplash.com/photo-1584568694244-14fbdf8dadb3?auto=format&fit=crop&w=600&q=80",
        sellerMinPrice: 12000,
        sellerName: "Ankit Verma",
        sellerPhone: "9876500005",
        decidedValue: 16000,
        discountPercent: 12,
        finalPrice: 14080,
        status: "approved",
        createdAt: new Date().toISOString()
      },
      {
        id: "p6",
        title: "Sony WH-1000XM5 Headphones",
        category: "Electronics",
        condition: "Like New",
        city: "Patna",
        desc: "Carry case included, barely used.",
        image: "https://images.unsplash.com/photo-1618366712010-f4ae9c647dcb?auto=format&fit=crop&w=600&q=80",
        sellerMinPrice: 16000,
        sellerName: "Priya Nair",
        sellerPhone: "9911223344",
        decidedValue: null,
        discountPercent: 0,
        finalPrice: null,
        status: "pending",
        createdAt: new Date().toISOString()
      }
    ],
    leads: []
  };
}

function readFileDB() {
  if (!fs.existsSync(DB_FILE)) {
    const seed = getSeedData();
    fs.writeFileSync(DB_FILE, JSON.stringify(seed, null, 2));
    return seed;
  }
  return JSON.parse(fs.readFileSync(DB_FILE, "utf8"));
}
function writeFileDB(data) {
  fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2));
}

async function getDealer() {
  if (mongoReady) {
    const doc = await settingsCol.findOne({ _id: "dealer" });
    if (doc) {
      const { _id, ...clean } = doc;
      return clean;
    }
  }
  return readFileDB().dealer;
}

async function saveDealer(dealerObj) {
  if (mongoReady) {
    await settingsCol.updateOne({ _id: "dealer" }, { $set: dealerObj }, { upsert: true });
    return;
  }
  const db = readFileDB();
  db.dealer = dealerObj;
  writeFileDB(db);
}

async function getAllProducts() {
  if (mongoReady) {
    return await productsCol.find({}, { projection: { _id: 0 } }).sort({ createdAt: -1 }).toArray();
  }
  return readFileDB().products;
}

async function addProduct(item) {
  if (mongoReady) {
    await productsCol.insertOne({ ...item });
    return;
  }
  const db = readFileDB();
  db.products.unshift(item);
  writeFileDB(db);
}

async function updateProduct(id, updates) {
  if (mongoReady) {
    const res = await productsCol.updateOne({ id }, { $set: updates });
    return res.matchedCount > 0;
  }
  const db = readFileDB();
  const idx = db.products.findIndex(p => p.id === id);
  if (idx === -1) return false;
  db.products[idx] = { ...db.products[idx], ...updates };
  writeFileDB(db);
  return true;
}

async function deleteProduct(id) {
  if (mongoReady) {
    await productsCol.deleteOne({ id });
    return;
  }
  const db = readFileDB();
  db.products = db.products.filter(p => p.id !== id);
  writeFileDB(db);
}

async function getAllLeads() {
  if (mongoReady) {
    return await leadsCol.find({}, { projection: { _id: 0 } }).sort({ createdAt: -1 }).toArray();
  }
  return readFileDB().leads;
}

async function addLead(lead) {
  if (mongoReady) {
    await leadsCol.insertOne({ ...lead });
    return;
  }
  const db = readFileDB();
  db.leads.unshift(lead);
  writeFileDB(db);
}

async function initDatabase() {
  if (!process.env.MONGODB_URI) {
    console.log("MONGODB_URI not set — using local db.json storage.");
    return;
  }
  try {
    const client = new MongoClient(process.env.MONGODB_URI);
    await client.connect();
    const db = client.db("olzo_marketplace");
    settingsCol = db.collection("settings");
    productsCol = db.collection("products");
    leadsCol = db.collection("leads");

    const seed = getSeedData();
    const existingDealer = await settingsCol.findOne({ _id: "dealer" });
    if (!existingDealer) {
      await settingsCol.insertOne({ _id: "dealer", ...seed.dealer });
    }
    const prodCount = await productsCol.countDocuments();
    if (prodCount === 0) {
      await productsCol.insertMany(seed.products);
    }
    mongoReady = true;
    console.log("Connected to MongoDB Atlas permanently!");
  } catch (err) {
    console.error("MongoDB connection failed, falling back to db.json:", err.message);
  }
}

function requireAdmin(req, res, next) {
  const token = req.headers["x-admin-token"];
  if (!token || !validTokens.has(token)) {
    return res.status(401).json({ error: "Unauthorized. Complete 2-Step Verification." });
  }
  next();
}

app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

app.get("/api/dealer", async (req, res) => {
  try {
    const dealer = await getDealer();
    res.json({
      name: dealer.name,
      phone: dealer.phone,
      whatsapp: dealer.whatsapp,
      email: dealer.email,
      city: dealer.city,
      photo: dealer.photo || ""
    });
  } catch (e) {
    res.status(500).json({ error: "Server error" });
  }
});

app.get("/api/products", async (req, res) => {
  try {
    const all = await getAllProducts();
    const publicList = all
      .filter(p => p.status === "approved")
      .map(p => ({
        id: p.id,
        title: p.title,
        category: p.category,
        condition: p.condition,
        city: titleCaseCity(p.city),
        desc: p.desc,
        image: p.image,
        decidedValue: p.decidedValue,
        discountPercent: p.discountPercent,
        finalPrice: p.finalPrice
      }));
    res.json(publicList);
  } catch (e) {
    res.status(500).json({ error: "Server error" });
  }
});

app.post("/api/products", async (req, res) => {
  try {
    const { title, category, condition, city, desc, image, sellerMinPrice, sellerName, sellerPhone } = req.body;
    if (!title || !city || !sellerMinPrice || !sellerName || !sellerPhone) {
      return res.status(400).json({ error: "Please fill all required fields." });
    }
    const item = {
      id: "p_" + Date.now(),
      title: String(title).trim(),
      category: String(category || "Other"),
      condition: String(condition || "Good"),
      city: titleCaseCity(city),
      desc: String(desc || "").trim(),
      image: String(image || ""),
      sellerMinPrice: Number(sellerMinPrice),
      sellerName: String(sellerName).trim(),
      sellerPhone: String(sellerPhone).trim(),
      decidedValue: null,
      discountPercent: 0,
      finalPrice: null,
      status: "pending",
      createdAt: new Date().toISOString()
    };
    await addProduct(item);
    res.status(201).json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: "Failed to save product" });
  }
});

app.post("/api/leads", async (req, res) => {
  try {
    const { productId, buyerName, buyerPhone, message } = req.body;
    if (!productId || !buyerName || !buyerPhone) {
      return res.status(400).json({ error: "Missing buyer details." });
    }
    await addLead({
      id: "l_" + Date.now(),
      productId: String(productId),
      buyerName: String(buyerName).trim(),
      buyerPhone: String(buyerPhone).trim(),
      message: String(message || "").trim(),
      createdAt: new Date().toISOString()
    });
    res.status(201).json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: "Failed to save inquiry" });
  }
});

app.post("/api/admin/send-otp", async (req, res) => {
  try {
    const dealer = await getDealer();
    const input10 = normalizeDigits(req.body.phone);
    const dealer10 = normalizeDigits(dealer.phone);

    if (!input10 || input10 !== dealer10) {
      return res.status(403).json({ error: "Contact number does not match the registered Dealer number." });
    }

    const code = String(Math.floor(100000 + Math.random() * 900000));
    currentOtp = { code, expiresAt: Date.now() + 5 * 60 * 1000 };

    if (process.env.FAST2SMS_API_KEY) {
      await fetch("https://www.fast2sms.com/dev/bulkV2", {
        method: "POST",
        headers: {
          authorization: process.env.FAST2SMS_API_KEY,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          route: "otp",
          variables_values: code,
          numbers: dealer10
        })
      });
      return res.json({ ok: true, message: "OTP sent to your mobile number via SMS." });
    }

    res.json({ ok: true, demoOtp: code, message: "Demo OTP generated." });
  } catch (e) {
    res.status(500).json({ error: "Failed to generate OTP" });
  }
});

app.post("/api/admin/verify-2fa", async (req, res) => {
  try {
    const dealer = await getDealer();
    const { phone, otp, pin } = req.body;
    const input10 = normalizeDigits(phone);
    const dealer10 = normalizeDigits(dealer.phone);

    if (input10 !== dealer10) {
      return res.status(403).json({ error: "Invalid dealer contact number." });
    }
    if (!currentOtp || Date.now() > currentOtp.expiresAt || String(otp).trim() !== currentOtp.code) {
      return res.status(401).json({ error: "Invalid or expired OTP." });
    }
    if (String(pin).trim() !== dealer.pin) {
      return res.status(401).json({ error: "Incorrect Dealer PIN." });
    }

    currentOtp = null;
    const token = crypto.randomBytes(24).toString("hex");
    validTokens.add(token);
    res.json({ ok: true, token });
  } catch (e) {
    res.status(500).json({ error: "Verification error" });
  }
});

app.get("/api/admin/data", requireAdmin, async (req, res) => {
  try {
    const [dealer, products, leads] = await Promise.all([getDealer(), getAllProducts(), getAllLeads()]);
    res.json({ dealer, products, leads });
  } catch (e) {
    res.status(500).json({ error: "Failed to load admin data" });
  }
});

app.patch("/api/admin/products/:id", requireAdmin, async (req, res) => {
  try {
    const { decidedValue, discountPercent, status } = req.body;
    const updates = {};
    if (decidedValue !== undefined) {
      const val = Number(decidedValue);
      const disc = Number(discountPercent || 0);
      if (val <= 0 || disc < 0 || disc >= 100) return res.status(400).json({ error: "Invalid values" });
      updates.decidedValue = val;
      updates.discountPercent = disc;
      updates.finalPrice = Math.round(val * (1 - disc / 100));
    }
    if (status) updates.status = status;

    const ok = await updateProduct(req.params.id, updates);
    if (!ok) return res.status(404).json({ error: "Not found" });
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: "Update failed" });
  }
});

app.delete("/api/admin/products/:id", requireAdmin, async (req, res) => {
  try {
    await deleteProduct(req.params.id);
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: "Delete failed" });
  }
});

app.put("/api/admin/dealer", requireAdmin, async (req, res) => {
  try {
    const current = await getDealer();
    const { name, phone, whatsapp, email, city, photo, pin } = req.body;
    const updated = {
      name: String(name || current.name).trim(),
      phone: String(phone || current.phone).trim(),
      whatsapp: String(whatsapp || current.whatsapp).replace(/\D/g, ""),
      email: String(email || current.email).trim(),
      city: titleCaseCity(city || current.city),
      photo: photo !== undefined ? photo : current.photo,
      pin: pin ? String(pin).trim() : current.pin
    };
    await saveDealer(updated);
    res.json({ ok: true, dealer: updated });
  } catch (e) {
    res.status(500).json({ error: "Failed to save dealer details" });
  }
});

initDatabase().then(() => {
  app.listen(PORT, () => console.log(`OLZO running on http://localhost:${PORT}`));
});
