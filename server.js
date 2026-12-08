import 'dotenv/config';
import express from 'express';
import OpenAI from 'openai';
import rateLimit from 'express-rate-limit';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const app = express();
const port = Number(process.env.PORT || 3000);
const model = process.env.OPENAI_MODEL || 'gpt-5.5';

app.disable('x-powered-by');
app.use(express.json({ limit: '30kb' }));
app.use('/api/', rateLimit({ windowMs: 60_000, limit: 20, standardHeaders: 'draft-8', legacyHeaders: false }));

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, aiConfigured: Boolean(process.env.OPENAI_API_KEY), model });
});

app.post('/api/academic-explanation', async (req, res) => {
  const { question, options, answerIndex } = req.body ?? {};

  if (typeof question !== 'string' || !question.trim() || question.length > 5000) {
    return res.status(400).json({ error: 'نص السؤال غير صالح أو طويل جداً.' });
  }
  if (!Array.isArray(options) || options.length !== 4 || options.some(x => typeof x !== 'string' || x.length > 1500)) {
    return res.status(400).json({ error: 'يجب إرسال أربعة اختيارات نصية.' });
  }
  if (!Number.isInteger(answerIndex) || answerIndex < 0 || answerIndex > 3) {
    return res.status(400).json({ error: 'رقم الإجابة الصحيحة غير صالح.' });
  }
  if (!process.env.OPENAI_API_KEY) {
    return res.status(503).json({ error: 'لم يتم إعداد OPENAI_API_KEY على الخادم بعد.' });
  }

  try {
    const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
    const correctLetter = 'ABCD'[answerIndex];
    const response = await client.responses.create({
      model,
      instructions: `أنت أستاذ جامعي متخصص في اللغة الإنجليزية واللسانيات والترجمة الأكاديمية. أجب باللغة العربية الفصحى، بدقة ووضوح، مع الحفاظ على المصطلحات الإنجليزية المهمة بين قوسين عند الحاجة. اعتمد حصراً على السؤال والاختيارات والإجابة المحددة التي يرسلها النظام. لا تغيّر الإجابة الصحيحة المحددة ولا تخمّن معلومات غير مدعومة. أعد JSON صالحاً فقط بالمفاتيح التالية: translation (ترجمة عربية دقيقة للسؤال)، translatedOptions (مصفوفة من أربعة نصوص بترجمة الاختيارات بالترتيب نفسه)، correctAnswer (حرف الإجابة ونصها الأصلي مع ترجمتها)، explanation (شرح أكاديمي مفصل لسبب صحة الإجابة، مع بيان موجز لسبب عدم ملاءمة كل اختيار آخر)، concept (شرح المصطلح أو الفكرة العلمية الأساسية). إذا كان السؤال غامضاً فاذكر ذلك بوضوح في explanation ولا تختلق سياقاً.`,
      input: JSON.stringify({ question, options, correctAnswerLetter: correctLetter, correctAnswerText: options[answerIndex] }),
      text: { format: { type: 'json_object' } },
      max_output_tokens: 1400
    });

    let data;
    try {
      data = JSON.parse(response.output_text);
    } catch {
      throw new Error('لم تُرجع خدمة الذكاء الاصطناعي تنسيق JSON صالحاً.');
    }

    const result = {
      translation: String(data.translation || ''),
      translatedOptions: Array.isArray(data.translatedOptions) ? data.translatedOptions.slice(0, 4).map(String) : [],
      correctAnswer: String(data.correctAnswer || `${correctLetter}. ${options[answerIndex]}`),
      explanation: String(data.explanation || ''),
      concept: String(data.concept || '')
    };
    if (!result.translation || !result.explanation) {
      throw new Error('الشرح الناتج غير مكتمل. حاول مرة أخرى.');
    }
    return res.json(result);
  } catch (error) {
    console.error('Academic explanation error:', error?.message || error);
    const status = error?.status === 401 ? 502 : 502;
    return res.status(status).json({ error: 'تعذر الحصول على الشرح من خدمة الذكاء الاصطناعي. تحقق من مفتاح API ورصيد الحساب ثم حاول مجدداً.' });
  }
});

app.use(express.static(__dirname, { extensions: ['html'] }));
app.use((_req, res) => res.sendFile(path.join(__dirname, 'index.html')));

app.listen(port, () => {
  console.log(`Study site running at http://localhost:${port}`);
});
