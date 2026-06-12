import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI, Type } from "@google/genai";

const app = express();
const PORT = 3000;

app.use(express.json({ limit: "50mb" }));

// Initialize Gemini Client
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY || "",
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    }
  }
});

// 1. API: Generate refined CV details using AI
app.post("/api/generate-cv", async (req, res) => {
  try {
    const {
      fullName,
      phone,
      email,
      address,
      education,
      school,
      skills,
      languages,
      courses,
      experience,
      hobbies,
      targetObjective,
      cvLang
    } = req.body;

    const prompt = `You are a high-end HR expert and professional resume consultant. 
    Analyze and refine the following raw CV details into a beautifully crafted, professional resume.
    
    Guidelines to follow:
    1. Language: Ensure the tone and vocabulary are in ${cvLang === 'ar' ? 'professional Arabic' : 'polished English'}.
    2. Objective: Refine this objective "${targetObjective || ''}" into a spectacular, powerful, and career-advancing profile statement.
    3. Experience: Improve and rewrite the professional, academic, or volunteer experience of "${experience || ''}" using highly active verbs and clean bullet points.
    4. Maintain the integrity of all original information (name, email, phone, address, or degree details).

    Original User Details:
    - Name: ${fullName}
    - Phone: ${phone}
    - Email: ${email}
    - Address: ${address}
    - Education: ${education}
    - School/Univ: ${school}
    - Skills raw: ${JSON.stringify(skills)}
    - Languages raw: ${JSON.stringify(languages)}
    - Courses raw: ${JSON.stringify(courses)}
    - Hobbies raw: ${JSON.stringify(hobbies)}
    `;

    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash",
      contents: prompt,
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            fullName: { type: Type.STRING },
            phone: { type: Type.STRING },
            email: { type: Type.STRING },
            address: { type: Type.STRING },
            objective: { type: Type.STRING },
            education: { type: Type.STRING },
            school: { type: Type.STRING },
            skills: { type: Type.ARRAY, items: { type: Type.STRING } },
            languages: { type: Type.ARRAY, items: { type: Type.STRING } },
            courses: { type: Type.ARRAY, items: { type: Type.STRING } },
            experience: { type: Type.STRING },
            hobbies: { type: Type.ARRAY, items: { type: Type.STRING } }
          },
          required: ["fullName", "phone", "email", "address", "objective", "education", "school", "skills", "languages", "courses", "experience", "hobbies"]
        }
      }
    });

    const refinedText = response.text || "";
    res.json({ text: refinedText });
  } catch (error: any) {
    console.error("AI Generation Error:", error);
    res.status(500).send(error?.message || "AI creation failed.");
  }
});

// 2. API: Verify payment receipt using Gemini AI
app.post("/api/verify-receipt", async (req, res) => {
  try {
    const { receipt, transactionId } = req.body;

    if (!receipt) {
      res.status(400).json({ success: false, message: "لم يتم إرفاق صورة إشعار الدفع!" });
      return;
    }
    if (!transactionId || transactionId.length < 4) {
      res.status(400).json({ success: false, message: "يرجى كتابة آخر 4 أرقام من رقم العملية للتحقق!" });
      return;
    }

    let mimeType = "image/png";
    let base64Data = receipt;

    if (receipt.startsWith("data:")) {
      const parts = receipt.split(";base64,");
      if (parts.length === 2) {
        mimeType = parts[0].replace("data:", "");
        base64Data = parts[1];
      }
    }

    const imagePart = {
      inlineData: {
        mimeType: mimeType,
        data: base64Data,
      },
    };

    const prompt = `You are an automated treasury and billing validation system.
Analyze the attached payment transfer receipt image and strictly verify the following criteria:
1. Is there a payment transfer of exactly 1000 Pounds (SDG / Pounds / "ألف جنيه") inside the receipt?
2. Are the following last 4 digits: "${transactionId}" present as part of the transaction/operation number in the receipt?

Analyze the receipt carefully. If the transfer amount is indeed 1,000 (or greater/equal for a promotion) and those 4 digits are written (usually as part of "رقم العملية" or transaction number), mark success as true.
Otherwise, specify success as false and provide a helpful, polite explanation in Arabic in the 'reason' field explaining what was missing or incorrect.

Format your reply as a JSON object with:
- success (boolean)
- reason (string, in Arabic)
`;

    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash",
      contents: [imagePart, { text: prompt }],
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            success: { type: Type.BOOLEAN },
            reason: { type: Type.STRING }
          },
          required: ["success", "reason"]
        }
      }
    });

    const resultText = response.text || "{}";
    let verificationResult;
    try {
      verificationResult = JSON.parse(resultText);
    } catch (e) {
      verificationResult = { success: false, reason: "فشل في معالجة الرد من الذكاء الاصطناعي. يرجى المحاولة مرة أخرى." };
    }

    res.json({
      success: verificationResult.success || false,
      message: verificationResult.reason || "التحقق غير مكتمل."
    });
  } catch (error: any) {
    console.error("AI Payment Verification Error:", error);
    res.status(500).send(error?.message || "فشلت عملية التحقق.");
  }
});

// Vite middleware flow
async function start() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on port ${PORT}`);
  });
}

start();
