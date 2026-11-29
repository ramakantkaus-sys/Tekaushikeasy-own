const Groq = require('groq-sdk');
const axios = require('axios');
const config = require('../config/env');
const { query } = require('../db/pool');

let groqClient = null;
function getGroq() {
  if (!groqClient && config.ai.groqApiKey) {
    groqClient = new Groq({ apiKey: config.ai.groqApiKey });
  }
  return groqClient;
}

async function completeChat(messages, opts = {}) {
  const groq = getGroq();
  if (groq) {
    const candidates = [opts.model || config.ai.groqModel || 'openai/gpt-oss-120b', 'openai/gpt-oss-20b', 'qwen/qwen3.8-27b'];
    for (const model of [...new Set(candidates)]) {
      try {
        const resp = await groq.chat.completions.create({
          model,
          messages,
          temperature: opts.temperature ?? 0.3,
          max_tokens: opts.maxTokens || 1024
        });
        const raw = resp.choices?.[0]?.message?.content?.trim() || '';
        return raw.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
      } catch (err) {
        console.warn(`[Groq ${model} fallback]`, err.message);
      }
    }
  }
  if (config.ai.geminiApiKey) {
    const promptText = messages.map(m => `${m.role.toUpperCase()}: ${m.content}`).join('\n\n');
    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent?key=${config.ai.geminiApiKey}`;
    const res = await axios.post(url, { contents: [{ parts: [{ text: promptText }] }] });
    return res.data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || '';
  }
  throw new Error('No AI provider configured (GROQ_API_KEY / GEMINI_API_KEY missing)');
}

async function doAiText(instruction, text) {
  return completeChat([
    { role: 'system', content: 'You are an expert school administration & academic writing assistant. Reply cleanly without markdown fences unless asked.' },
    { role: 'user', content: `${instruction}\n\nText:\n${text || ''}` }
  ]);
}

async function runAiSqlReport(naturalQuery) {
  const start = Date.now();
  const schemaSummary = `
PostgreSQL 18 tables in database teckausigy_own:
- crm_enquiries(id, enquiry_no, student_name, mobile, email, course_name, source, lead_priority, status, created_at)
- crm_admission_stages(id, name, sequence_order, sla_hours)
- students(id, enrollment_no, roll_no, first_name, last_name, gender, father_name, mobile, status, admission_date)
- courses(id, name, code, sequence_order)
- batches(id, name, code, section, course_id)
- employees(id, employee_code, first_name, last_name, email, mobile, staff_category, status)
- fee_installments(id, student_id, installment_name, amount, waiver_amount, fine_amount, paid_amount, due_date, status)
- payments(id, student_id, reference_no, payment_mode, amount, fine, status, payment_date)
- ledgers(id, name, group_name, code, opening_balance, current_balance)
- lms_courses(id, title, is_published)
- transport_vehicles(id, name, registration_no, driver_name, status)
Only generate a single read-only PostgreSQL SELECT query (LIMIT 100 max). Return ONLY raw SQL with no markdown backticks or commentary.
`.trim();

  let generatedSql = await completeChat([
    { role: 'system', content: schemaSummary },
    { role: 'user', content: `Generate a safe PostgreSQL SELECT query for: ${naturalQuery}` }
  ], { temperature: 0.1 });

  generatedSql = generatedSql.replace(/```sql/gi, '').replace(/```/g, '').trim().replace(/;+$/, '');
  if (!/^select\s+/i.test(generatedSql) || /\b(insert|update|delete|drop|alter|truncate|grant|revoke|create)\b/i.test(generatedSql)) {
    throw new Error('Rejected non-read-only SQL from AI');
  }

  const res = await query(generatedSql);
  const selectedTables = [...generatedSql.matchAll(/\b(?:from|join)\s+([a-zA-Z0-9_]+)/gi)].map(m => m[1]);
  return {
    Query: naturalQuery,
    ImprovedQuery: naturalQuery,
    GeneratedSql: generatedSql,
    SelectedTables: [...new Set(selectedTables)],
    OutputType: 'DynamicList',
    Data: res.rows,
    File: null,
    DurationMs: Date.now() - start
  };
}

module.exports = { completeChat, doAiText, runAiSqlReport };
