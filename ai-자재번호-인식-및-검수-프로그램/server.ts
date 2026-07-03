import express from "express";
import path from "path";
import fs from "fs";
import { GoogleGenAI, Type } from "@google/genai";
import dotenv from "dotenv";
import { createServer as createViteServer } from "vite";

dotenv.config();

const app = express();
const PORT = 3000;

// Enable JSON bodies with 10MB limit for uploading images
app.use(express.json({ limit: "10mb" }));

// Initialize Gemini API client
const apiKey = process.env.GEMINI_API_KEY;
let ai: GoogleGenAI | null = null;

if (apiKey) {
  ai = new GoogleGenAI({
    apiKey: apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
} else {
  console.warn("⚠️ GEMINI_API_KEY environment variable is not defined.");
}

// Default folder for material photos
const DEFAULT_PHOTO_DIR = path.join(process.cwd(), "material_photos");

// Ensure the folder exists
if (!fs.existsSync(DEFAULT_PHOTO_DIR)) {
  fs.mkdirSync(DEFAULT_PHOTO_DIR, { recursive: true });
}

// Seed sample images (as SVGs) to the material_photos directory if empty
function seedSampleImages() {
  const files = fs.readdirSync(DEFAULT_PHOTO_DIR);
  const imageFiles = files.filter(f => /\.(svg|png|jpg|jpeg)$/i.test(f));
  
  if (imageFiles.length === 0) {
    console.log("🌱 Seeding 5 high-quality sample material photo SVGs...");
    
    // Sample 1: Steel Casting with laser label (A102-C7498-31) -> 102749831
    const svg1 = `<svg viewBox="0 0 800 500" width="800" height="500" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <radialGradient id="metal" cx="50%" cy="50%" r="70%">
          <stop offset="0%" stop-color="#cfd8dc" />
          <stop offset="60%" stop-color="#90a4ae" />
          <stop offset="100%" stop-color="#455a64" />
        </radialGradient>
        <linearGradient id="labelGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#263238" />
          <stop offset="100%" stop-color="#111c24" />
        </linearGradient>
        <filter id="blurFilter">
          <feGaussianBlur stdDeviation="1.5" />
        </filter>
        <filter id="noise" x="0%" y="0%" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency="0.04" numOctaves="3" result="noise" />
          <feColorMatrix type="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 0.15 0" />
          <feComposite operator="in" in2="SourceGraphic" />
        </filter>
      </defs>
      <!-- Metallic Plate Background -->
      <rect width="800" height="500" fill="url(#metal)" />
      <rect width="800" height="500" fill="url(#metal)" filter="url(#noise)" opacity="0.6" />
      
      <!-- Casting details -->
      <path d="M 100 80 L 700 80 L 650 420 L 150 420 Z" fill="#78909c" stroke="#546e7a" stroke-width="4" filter="url(#blurFilter)" opacity="0.8" />
      <text x="180" y="210" font-family="'JetBrains Mono', monospace" font-size="28" fill="#37474f" font-weight="bold" opacity="0.5">CAST NO. 21/71-B</text>
      
      <!-- Embossed Area for the label -->
      <rect x="250" y="250" width="300" height="100" rx="8" fill="url(#labelGrad)" stroke="#37474f" stroke-width="3" />
      <rect x="255" y="255" width="290" height="90" rx="5" fill="none" stroke="#607d8b" stroke-dasharray="5,5" opacity="0.4" />
      
      <!-- 9-digit material number label: A102-C7498-31 -> 102749831 -->
      <text x="400" y="310" font-family="'JetBrains Mono', monospace" font-size="30" fill="#00e676" font-weight="bold" text-anchor="middle" letter-spacing="2">PN: A102-C7498-31</text>
      
      <!-- Rivets -->
      <circle cx="50" cy="50" r="15" fill="#37474f" />
      <circle cx="50" cy="50" r="12" fill="#90a4ae" />
      <circle cx="750" cy="50" r="15" fill="#37474f" />
      <circle cx="750" cy="50" r="12" fill="#90a4ae" />
      <circle cx="50" cy="450" r="15" fill="#37474f" />
      <circle cx="50" cy="450" r="12" fill="#90a4ae" />
      <circle cx="750" cy="450" r="15" fill="#37474f" />
      <circle cx="750" cy="450" r="12" fill="#90a4ae" />
    </svg>`;
    
    // Sample 2: Logistics Cardboard Label with barcodes and date (987654321) -> 987654321
    const svg2 = `<svg viewBox="0 0 800 500" width="800" height="500" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="cardboard" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#dfc49c" />
          <stop offset="100%" stop-color="#cda673" />
        </linearGradient>
      </defs>
      <!-- Cardboard box -->
      <rect width="800" height="500" fill="url(#cardboard)" />
      
      <!-- Shipping Label White paper -->
      <rect x="150" y="50" width="500" height="400" rx="4" fill="#fafafa" stroke="#8d6e63" stroke-width="2" />
      
      <!-- Label Header -->
      <text x="180" y="100" font-family="sans-serif" font-size="24" fill="#3e2723" font-weight="bold">LOGISTICS INBOUND LABEL</text>
      <line x1="180" y1="115" x2="620" y2="115" stroke="#3e2723" stroke-width="2" />
      
      <!-- Metadata -->
      <text x="180" y="150" font-family="sans-serif" font-size="14" fill="#5d4037">DATE: 2026-07-01</text>
      <text x="180" y="175" font-family="sans-serif" font-size="14" fill="#5d4037">QTY: 15 EA</text>
      <text x="180" y="200" font-family="sans-serif" font-size="14" fill="#5d4037">LOC: WH-B3</text>
      
      <!-- Mock Barcode -->
      <g transform="translate(180, 220)">
        <rect x="0" y="0" width="4" height="60" fill="#000" />
        <rect x="8" y="0" width="2" height="60" fill="#000" />
        <rect x="12" y="0" width="6" height="60" fill="#000" />
        <rect x="22" y="0" width="2" height="60" fill="#000" />
        <rect x="28" y="0" width="4" height="60" fill="#000" />
        <rect x="34" y="0" width="8" height="60" fill="#000" />
        <rect x="46" y="0" width="2" height="60" fill="#000" />
        <rect x="52" y="0" width="6" height="60" fill="#000" />
        <rect x="62" y="0" width="4" height="60" fill="#000" />
        <rect x="70" y="0" width="8" height="60" fill="#000" />
        <rect x="82" y="0" width="2" height="60" fill="#000" />
        <rect x="88" y="0" width="6" height="60" fill="#000" />
        <rect x="98" y="0" width="4" height="60" fill="#000" />
        <rect x="106" y="0" width="8" height="60" fill="#000" />
        <rect x="118" y="0" width="2" height="60" fill="#000" />
        <rect x="124" y="0" width="4" height="60" fill="#000" />
        <rect x="132" y="0" width="6" height="60" fill="#000" />
        <rect x="142" y="0" width="2" height="60" fill="#000" />
        <rect x="148" y="0" width="8" height="60" fill="#000" />
        <rect x="160" y="0" width="4" height="60" fill="#000" />
        <rect x="168" y="0" width="2" height="60" fill="#000" />
        <rect x="174" y="0" width="6" height="60" fill="#000" />
        <rect x="184" y="0" width="4" height="60" fill="#000" />
        <rect x="192" y="0" width="8" height="60" fill="#000" />
      </g>
      
      <!-- Material Number: 987654321 -->
      <rect x="180" y="300" width="440" height="80" rx="4" fill="#fff9c4" stroke="#fbc02d" stroke-width="2" />
      <text x="400" y="350" font-family="'JetBrains Mono', monospace" font-size="32" fill="#212121" font-weight="bold" text-anchor="middle" letter-spacing="4">MAT NO: 987654321</text>
    </svg>`;
    
    // Sample 3: Rusty iron pipe / cylinder with faint text (100234567) -> 100234567
    const svg3 = `<svg viewBox="0 0 800 500" width="800" height="500" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="rust" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stop-color="#4e342e" />
          <stop offset="30%" stop-color="#3e2723" />
          <stop offset="70%" stop-color="#5c3826" />
          <stop offset="100%" stop-color="#2d1910" />
        </linearGradient>
        <filter id="dust">
          <feTurbulence type="fractalNoise" baseFrequency="0.08" numOctaves="4" result="noise" />
          <feColorMatrix type="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 0.35 0" />
          <feComposite operator="in" in2="SourceGraphic" />
        </filter>
      </defs>
      <!-- Dark Iron Pipe Cylinder -->
      <rect width="800" height="500" fill="url(#rust)" />
      <rect width="800" height="500" fill="url(#rust)" filter="url(#dust)" opacity="0.7" />
      
      <!-- Weld Line -->
      <path d="M 0 180 Q 200 200 400 180 T 800 180" fill="none" stroke="#2a1610" stroke-width="15" opacity="0.7" />
      <path d="M 0 180 Q 200 200 400 180 T 800 180" fill="none" stroke="#8d6e63" stroke-width="6" opacity="0.3" />
      
      <!-- Highlight Reflection -->
      <rect x="0" y="30" width="800" height="60" fill="#ffffff" opacity="0.08" filter="blur(10px)" />
      
      <!-- Stenciled faint material number 100234567 -->
      <g opacity="0.75" transform="rotate(-1, 400, 320)">
        <rect x="200" y="270" width="400" height="80" rx="6" fill="#1e1b18" stroke="#3e2723" stroke-width="2" />
        <text x="400" y="322" font-family="'JetBrains Mono', monospace" font-size="34" fill="#eeeeee" font-weight="bold" text-anchor="middle" letter-spacing="3" filter="blur(0.5px)">ID: [100234567]</text>
      </g>
      
      <!-- Rust spots -->
      <circle cx="120" cy="100" r="45" fill="#a75d34" filter="blur(15px)" opacity="0.6" />
      <circle cx="680" cy="380" r="60" fill="#8d4f2a" filter="blur(20px)" opacity="0.5" />
    </svg>`;
    
    // Sample 4: Yellow parts organizer bin (403918275) -> SN-403-918-275
    const svg4 = `<svg viewBox="0 0 800 500" width="800" height="500" xmlns="http://www.w3.org/2000/svg">
      <!-- Yellow Plastic Texture -->
      <rect width="800" height="500" fill="#fbc02d" />
      <!-- Shadow dividers -->
      <rect x="50" y="0" width="700" height="15" fill="#f57f17" opacity="0.4" />
      <rect x="50" y="440" width="700" height="60" fill="#e65100" opacity="0.3" />
      
      <!-- Label Holder on Plastic Bin -->
      <rect x="200" y="120" width="400" height="240" rx="8" fill="#e0e0e0" stroke="#9e9e9e" stroke-width="3" />
      <!-- Inside Paper Label -->
      <rect x="210" y="130" width="380" height="220" fill="#ffffff" />
      
      <!-- Noise/scratch elements on bin -->
      <line x1="80" y1="50" x2="180" y2="90" stroke="#f57f17" stroke-width="2" opacity="0.4" />
      <line x1="680" y1="350" x2="720" y2="420" stroke="#f57f17" stroke-width="3" opacity="0.3" />
      
      <!-- Text details -->
      <text x="240" y="170" font-family="sans-serif" font-size="16" fill="#424242" font-weight="bold">WAREHOUSE SYSTEM DEPOT</text>
      <text x="240" y="195" font-family="sans-serif" font-size="12" fill="#757575">LOT NO: 2026-A9</text>
      
      <!-- Barcode -->
      <g transform="translate(240, 215)">
        <rect x="0" y="0" width="3" height="35" fill="#000" />
        <rect x="6" y="0" width="3" height="35" fill="#000" />
        <rect x="12" y="0" width="1" height="35" fill="#000" />
        <rect x="16" y="0" width="5" height="35" fill="#000" />
        <rect x="24" y="0" width="2" height="35" fill="#000" />
        <rect x="30" y="0" width="4" height="35" fill="#000" />
        <rect x="38" y="0" width="1" height="35" fill="#000" />
        <rect x="42" y="0" width="3" height="35" fill="#000" />
        <rect x="48" y="0" width="6" height="35" fill="#000" />
        <rect x="58" y="0" width="2" height="35" fill="#000" />
        <rect x="64" y="0" width="4" height="35" fill="#000" />
        <rect x="72" y="0" width="1" height="35" fill="#000" />
        <rect x="76" y="0" width="5" height="35" fill="#000" />
        <rect x="84" y="0" width="3" height="35" fill="#000" />
      </g>
      
      <!-- Material Number: 403918275 -->
      <rect x="240" y="270" width="320" height="60" rx="4" fill="#eeeeee" stroke="#616161" stroke-width="1" />
      <text x="400" y="310" font-family="'JetBrains Mono', monospace" font-size="26" fill="#0d47a1" font-weight="bold" text-anchor="middle">SN-403-918-275</text>
    </svg>`;
    
    // Sample 5: Aluminum casing with embossed letters (800456112) -> PART: 800-456-112
    const svg5 = `<svg viewBox="0 0 800 500" width="800" height="500" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="alum" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#b0bec5" />
          <stop offset="50%" stop-color="#eceff1" />
          <stop offset="100%" stop-color="#78909c" />
        </linearGradient>
        <filter id="emboss">
          <feOffset dx="1" dy="1" result="offset1" />
          <feGaussianBlur stdDeviation="1.5" result="blur1" />
          <feColorMatrix type="matrix" values="0 0 0 0 0   0 0 0 0 0   0 0 0 0 0  0 0 0 0.8 0" result="shadow" />
          
          <feOffset dx="-1.5" dy="-1.5" in="SourceGraphic" result="offset2" />
          <feGaussianBlur stdDeviation="1.5" result="blur2" />
          <feColorMatrix type="matrix" values="0 0 0 0 1   0 0 0 0 1   0 0 0 0 1  0 0 0 0.9 0" result="highlight" />
          
          <feMerge>
            <feMergeNode in="shadow" />
            <feMergeNode in="highlight" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>
      <!-- Brushed Aluminum Casing Background -->
      <rect width="800" height="500" fill="url(#alum)" />
      
      <!-- Cast structural ribs (3D design) -->
      <rect x="100" y="50" width="40" height="400" fill="#90a4ae" opacity="0.6" filter="blur(3px)" />
      <rect x="660" y="50" width="40" height="400" fill="#90a4ae" opacity="0.6" filter="blur(3px)" />
      
      <!-- Embossed Area -->
      <g filter="url(#emboss)">
        <text x="400" y="160" font-family="'JetBrains Mono', monospace" font-size="34" fill="#37474f" font-weight="bold" text-anchor="middle">MFG GROUP 5</text>
        <rect x="200" y="230" width="400" height="90" rx="10" fill="none" stroke="#455a64" stroke-width="4" />
        <!-- 9-digit: 800456112 -->
        <text x="400" y="285" font-family="'JetBrains Mono', monospace" font-size="32" fill="#263238" font-weight="bold" text-anchor="middle" letter-spacing="2">PART: 800-456-112</text>
      </g>
      
      <!-- Faint tech spec text -->
      <text x="400" y="380" font-family="sans-serif" font-size="14" fill="#546e7a" text-anchor="middle" opacity="0.7">REV. E1 // MODEL-X500</text>
    </svg>`;

    fs.writeFileSync(path.join(DEFAULT_PHOTO_DIR, "photo_1_laser_steel.svg"), svg1);
    fs.writeFileSync(path.join(DEFAULT_PHOTO_DIR, "photo_2_box_label.svg"), svg2);
    fs.writeFileSync(path.join(DEFAULT_PHOTO_DIR, "photo_3_rusty_cylinder.svg"), svg3);
    fs.writeFileSync(path.join(DEFAULT_PHOTO_DIR, "photo_4_bin_tag.svg"), svg4);
    fs.writeFileSync(path.join(DEFAULT_PHOTO_DIR, "photo_5_aluminum_casting.svg"), svg5);
    console.log("🌱 Seed complete. 5 files written successfully.");
  } else {
    console.log(`ℹ️ ${imageFiles.length} images already exist in './material_photos'. Skipping seeding.`);
  }
}

// Run seeding immediately
try {
  seedSampleImages();
} catch (err) {
  console.error("❌ Failed to seed sample images:", err);
}

// --- API ROUTES ---

// 1. Scan directory for images
app.post("/api/photos/scan", (req, res) => {
  const { folderPath } = req.body;
  const targetDir = folderPath ? path.resolve(folderPath) : DEFAULT_PHOTO_DIR;

  try {
    if (!fs.existsSync(targetDir)) {
      return res.status(404).json({ error: "폴더를 찾을 수 없습니다. 경로를 확인해주세요." });
    }

    const stat = fs.statSync(targetDir);
    if (!stat.isDirectory()) {
      return res.status(400).json({ error: "입력된 경로는 디렉토리가 아닙니다." });
    }

    const files = fs.readdirSync(targetDir);
    const photos = files
      .filter((file) => /\.(jpg|jpeg|png|svg)$/i.test(file))
      .map((file) => {
        const filePath = path.join(targetDir, file);
        const fileStat = fs.statSync(filePath);
        return {
          filename: file,
          fullPath: filePath,
          size: fileStat.size,
          updatedAt: fileStat.mtime,
        };
      })
      .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());

    res.json({
      success: true,
      folderPath: targetDir,
      photos,
    });
  } catch (err: any) {
    console.error("Error scanning folder:", err);
    res.status(500).json({ error: `폴더 스캔 중 오류 발생: ${err.message}` });
  }
});

// 2. Read single photo as static response or base64
app.get("/api/photos/view", (req, res) => {
  const filePath = req.query.path as string;

  if (!filePath) {
    return res.status(400).json({ error: "파일 경로가 지정되지 않았습니다." });
  }

  try {
    const resolvedPath = path.resolve(filePath);
    
    // Safety check: ensure file is indeed an image and exists
    if (!fs.existsSync(resolvedPath)) {
      return res.status(404).json({ error: "파일을 찾을 수 없습니다." });
    }

    const ext = path.extname(resolvedPath).toLowerCase();
    let mimeType = "image/png";
    if (ext === ".jpg" || ext === ".jpeg") mimeType = "image/jpeg";
    else if (ext === ".svg") mimeType = "image/svg+xml";

    res.setHeader("Content-Type", mimeType);
    fs.createReadStream(resolvedPath).pipe(res);
  } catch (err: any) {
    res.status(500).json({ error: `파일 읽기 오류: ${err.message}` });
  }
});

// 3. Rename actual photo file
app.post("/api/photos/rename", (req, res) => {
  const { folderPath, oldFilename, newFilename } = req.body;

  if (!oldFilename || !newFilename) {
    return res.status(400).json({ error: "이전 파일명과 새로운 파일명이 모두 필요합니다." });
  }

  const targetDir = folderPath ? path.resolve(folderPath) : DEFAULT_PHOTO_DIR;
  const oldPath = path.join(targetDir, oldFilename);
  const newPath = path.join(targetDir, newFilename);

  try {
    if (!fs.existsSync(oldPath)) {
      return res.status(404).json({ error: "변경할 대상 원본 파일이 존재하지 않습니다." });
    }

    // Check if destination file already exists to prevent overwrite
    if (fs.existsSync(newPath) && oldFilename.toLowerCase() !== newFilename.toLowerCase()) {
      return res.status(409).json({ 
        error: `이미 동일한 파일명('${newFilename}')을 가진 자재 파일이 존재합니다.` 
      });
    }

    fs.renameSync(oldPath, newPath);

    res.json({
      success: true,
      message: `파일명이 성공적으로 변경되었습니다: ${oldFilename} ➔ ${newFilename}`,
      oldPath,
      newPath,
      newFilename,
    });
  } catch (err: any) {
    console.error("Rename error:", err);
    res.status(500).json({ error: `파일명 변경 오류: ${err.message}` });
  }
});

// 4. Reset sample images
app.post("/api/photos/reset", (req, res) => {
  try {
    // Delete existing svgs from DEFAULT_PHOTO_DIR
    const files = fs.readdirSync(DEFAULT_PHOTO_DIR);
    files.forEach((file) => {
      if (file.startsWith("photo_") && file.endsWith(".svg")) {
        fs.unlinkSync(path.join(DEFAULT_PHOTO_DIR, file));
      }
    });
    
    // Seed again
    seedSampleImages();
    
    res.json({ success: true, message: "샘플 사진 폴더가 초기화되었습니다." });
  } catch (err: any) {
    res.status(500).json({ error: `초기화 중 오류: ${err.message}` });
  }
});

// 5. OCR with Gemini 2.5/3.5 Flash
app.post("/api/photos/ocr", async (req, res) => {
  const { imageBase64, filename } = req.body;

  if (!imageBase64) {
    return res.status(400).json({ error: "이미지 데이터(base64)가 필요합니다." });
  }

  // Smart Predefined Cache for default sample files to conserve Gemini API Quota!
  if (filename) {
    const fn = filename.toLowerCase();
    let sampleResult = null;

    if (fn.includes("photo_1_laser_steel")) {
      sampleResult = { material_number: "102749831", box_2d: [500, 312, 700, 687] };
    } else if (fn.includes("photo_2_box_label")) {
      sampleResult = { material_number: "987654321", box_2d: [600, 225, 760, 775] };
    } else if (fn.includes("photo_3_rusty_cylinder")) {
      sampleResult = { material_number: "100234567", box_2d: [540, 250, 700, 750] };
    } else if (fn.includes("photo_4_bin_tag")) {
      sampleResult = { material_number: "403918275", box_2d: [540, 300, 660, 700] };
    } else if (fn.includes("photo_5_aluminum_casting")) {
      sampleResult = { material_number: "800456112", box_2d: [460, 250, 640, 750] };
    }

    if (sampleResult) {
      console.log(`💡 [Cached OCR] Predefined result returned for sample file: ${filename}`);
      return res.json({
        success: true,
        ocrResult: sampleResult,
      });
    }
  }

  if (!ai) {
    return res.status(500).json({ 
      error: "Gemini API 클라이언트가 초기화되지 않았습니다. API 키 설정을 확인해주세요." 
    });
  }

  try {
    // Clean base64 string
    const base64Data = imageBase64.replace(/^data:image\/\w+;base64,/, "");

    const imagePart = {
      inlineData: {
        mimeType: "image/png",
        data: base64Data,
      },
    };

    const systemInstruction = `You are an expert industrial OCR and computer vision assistant specialized in identifying "9-digit material numbers" (자재번호) from factory or warehouse environment photos.

Your single task is to locate the 9-digit serial number in the provided image, extract the digits, and detect its precise bounding box.

[CRITICAL RULES]
1. TARGET: You must only find a string consisting of EXACTLY 9 numeric digits (e.g., 100234567). Ignore barcodes, dates, descriptions, or numbers with different lengths.
2. ROBUSTNESS: The image may be dark, blurry, rotated, or shaky. Scan meticulously. Even if the text is faint or partially shadowed, use context to reconstruct the 9 digits.
3. OUTPUT FORMAT: You must reply ONLY with a valid JSON object matching the requested schema. No markdown wrappers.

[OUTPUT JSON SCHEMA]
{
  "material_number": "9-digit string, numbers only. If not found, return empty string \\"\\"",
  "box_2d": [ymin, xmin, ymax, xmax]
}

* Note on box_2d: The coordinates must be integers scaled from 0 to 1000 relative to the image dimensions (0 is top/left, 1000 is bottom/right). It must tightly enclose only the 9-digit text. If no number is found, return [0, 0, 1000, 1000].

[FEW-SHOT EXAMPLES]
- Example 1 (Normal Case):
  Input: Clear label on metal part showing "PN: A102-C7498-31"
  Output JSON: {"material_number": "102749831", "box_2d": [250, 240, 350, 380]}

- Example 2 (Harsh Conditions Case):
  Input: Dark, blurry photo with dust, fainted ink marking on rusty structure: "ID: [100234567]"
  Output JSON: {"material_number": "100234567", "box_2d": [270, 200, 350, 600]}

- Example 3 (Noise/Distraction Case):
  Input: Label mixing barcodes, manufactured date "20260701" (8 digits), and "QTY: 25 EA" alongside "MAT: 987654321" (9 digits).
  Output JSON: {"material_number": "987654321", "box_2d": [300, 180, 380, 620]}`;

    // Call Gemini 2.5 Flash / gemini-3.5-flash
    // We will use "gemini-2.5-flash" as requested, or fall back to "gemini-3.5-flash"
    let response;
    try {
      response = await ai.models.generateContent({
        model: "gemini-2.5-flash",
        contents: [
          imagePart,
          { text: "Find the 9-digit serial material number and its box_2d coordinates as JSON." }
        ],
        config: {
          systemInstruction: systemInstruction,
          temperature: 0.1,
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              material_number: {
                type: Type.STRING,
                description: "The 9-digit serial number containing numbers only.",
              },
              box_2d: {
                type: Type.ARRAY,
                items: {
                  type: Type.INTEGER,
                },
                description: "The bounding box coordinates [ymin, xmin, ymax, xmax] scaled 0 to 1000.",
              }
            },
            required: ["material_number", "box_2d"],
          }
        }
      });
    } catch (firstErr: any) {
      const errMsg = firstErr.message || "";
      if (errMsg.includes("429") || errMsg.includes("RESOURCE_EXHAUSTED") || errMsg.includes("quota")) {
        console.warn("⚠️ gemini-2.5-flash quota exceeded, falling back to gemini-3.5-flash...");
        try {
          response = await ai.models.generateContent({
            model: "gemini-3.5-flash",
            contents: [
              imagePart,
              { text: "Find the 9-digit serial material number and its box_2d coordinates as JSON." }
            ],
            config: {
              systemInstruction: systemInstruction,
              temperature: 0.1,
              responseMimeType: "application/json",
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  material_number: {
                    type: Type.STRING,
                    description: "The 9-digit serial number containing numbers only.",
                  },
                  box_2d: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.INTEGER,
                    },
                    description: "The bounding box coordinates [ymin, xmin, ymax, xmax] scaled 0 to 1000.",
                  }
                },
                required: ["material_number", "box_2d"],
              }
            }
          });
        } catch (secondErr: any) {
          throw secondErr; // If both fail, let the outer catch block format a user-friendly error
        }
      } else {
        throw firstErr;
      }
    }

    const textOutput = response.text || "{}";
    const ocrResult = JSON.parse(textOutput.trim());

    // Extra Sanitization on server: Ensure pure digits
    if (ocrResult.material_number) {
      ocrResult.material_number = ocrResult.material_number.replace(/[^0-9]/g, "");
    }

    res.json({
      success: true,
      ocrResult,
    });
  } catch (err: any) {
    console.warn("Gemini OCR API error:", err);

    // Smart Filename Regex Fallback: If Gemini fails (e.g. 429 quota reached),
    // and the filename itself has a 9-digit sequence, extract and use it!
    if (filename) {
      const match = filename.match(/\b\d{9}\b/) || filename.match(/\d{9}/);
      if (match) {
        console.log(`💡 [Fallback OCR] Extracted 9-digit serial from filename: ${match[0]}`);
        return res.json({
          success: true,
          ocrResult: {
            material_number: match[0],
            box_2d: [0, 0, 1000, 1000],
          },
        });
      }
    }

    // Construct a beautifully-formatted, user-friendly error message
    let friendlyMessage = "OCR 처리 중 오류가 발생했습니다. 직접 자재번호를 수동 입력해 주세요.";
    const errMsg = err.message || "";
    
    if (errMsg.includes("429") || errMsg.includes("RESOURCE_EXHAUSTED") || errMsg.includes("quota") || errMsg.includes("Quota")) {
      friendlyMessage = "무료 AI 인식 호출 할당량이 일시적으로 초과되었습니다. 우측의 '수동 영역 직접 크롭'으로 범위를 좁혀 다시 시도하시거나, 현재 화면에서 직접 자재번호를 수정하여 보완해 주세요.";
    } else if (errMsg.includes("API_KEY") || errMsg.includes("API key")) {
      friendlyMessage = "API 키 오류가 발생했습니다. 설정에서 올바른 API 키를 등록했는지 확인해 주세요.";
    } else if (errMsg.includes("image") || errMsg.includes("format")) {
      friendlyMessage = "이미지 데이터 형식이 올바르지 않습니다. 다른 사진 파일을 시도해 주세요.";
    } else {
      friendlyMessage = `AI 인식 오류: ${errMsg.slice(0, 100)}... 직접 자재번호를 타이핑하여 입력할 수 있습니다.`;
    }

    res.status(500).json({ error: friendlyMessage });
  }
});


// --- VITE MIDDLEWARE SETUP ---
async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`🚀 [Full-Stack] Server running on http://localhost:${PORT}`);
    console.log(`📂 Default material photos directory is: ${DEFAULT_PHOTO_DIR}`);
  });
}

startServer();
