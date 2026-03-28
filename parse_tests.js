/**
 * parse_tests.js — парсить DOCX і генерує questions.json
 * Запуск: node parse_tests.js
 */

const mammoth = require('./node_modules/mammoth');
const fs = require('fs');
const path = require('path');

const DOCX_FILE = 'Тести 2019-20 (М1).docx';
const JSON_FILE = 'questions.json';

// Літери варіантів (кирилиця + латиниця)
const LETTERS_STR = 'АABВСCДDЕEаabвсcдdеe';
const LETTER_PREFIX_RE = new RegExp(`^([${LETTERS_STR}])[.)]\\s*`, 'u');

// Нормалізація літери
function normLetter(l) {
  const m = { 'А':'А','а':'А','A':'A','a':'A','B':'B','b':'B',
              'В':'В','в':'В','C':'C','c':'C','С':'С','с':'С',
              'D':'D','d':'D','Д':'Д','д':'Д','E':'E','e':'E','Е':'Е','е':'Е' };
  return m[l] || l.toUpperCase();
}

// Чи є рядок питанням (закінчується на : або ?)
function isQuestion(line) {
  if (!line || line.length < 10) return false;
  // Відповідь НЕ є питанням
  if (line.startsWith('*')) return false;
  if (LETTER_PREFIX_RE.test(line)) return false;
  // Питання закінчується на : або ?
  return /[?:]$/.test(line);
}

/**
 * Розбиває рядок що може містити кілька відповідей у форматі "А. текст В. текст С. текст"
 * або просто повертає [{letter: null, rawText: line}] для рядків без префіксів
 */
function extractAnswerParts(line) {
  const prefixMatch = LETTER_PREFIX_RE.exec(line);

  if (!prefixMatch) {
    // Рядок без літерного префіксу — одна відповідь
    return [{ letter: null, rawText: line }];
  }

  // Рядок з літерним префіксом — можуть бути вбудовані підрядники "В. С. Д."
  const firstLetter = normLetter(prefixMatch[1]);
  let rest = line.slice(prefixMatch[0].length);

  // Шукаємо вбудовані підрядники: пробіл + літера + крапка/дужка + пробіл АБО табуляція
  const inlineSplitRe = new RegExp(`[\\s\\t]+([${LETTERS_STR}])[.)]\\s+`, 'gu');

  const parts = [];
  let lastIndex = 0;
  let lastLetter = firstLetter;
  let m;

  while ((m = inlineSplitRe.exec(rest)) !== null) {
    const chunk = rest.slice(lastIndex, m.index).trim();
    parts.push({ letter: lastLetter, rawText: chunk });
    lastLetter = normLetter(m[1]);
    lastIndex = inlineSplitRe.lastIndex;
  }
  parts.push({ letter: lastLetter, rawText: rest.slice(lastIndex).trim() });

  return parts;
}

/**
 * Перетворює частину відповіді у об'єкт відповіді
 * letterCounter — лічильник для автоматичних літер (А, В, С...)
 */
const AUTO_LETTERS = ['А','В','С','Д','Е','F','G','H'];
function makeAnswer(part, autoIdx) {
  let { letter, rawText } = part;
  let isCorrect = false;

  if (rawText.startsWith('*')) {
    isCorrect = true;
    rawText = rawText.slice(1).trim();
  }

  // Якщо літери немає — призначаємо автоматично
  if (!letter) letter = AUTO_LETTERS[autoIdx] || String(autoIdx + 1);

  return { letter, text: rawText, correct: isCorrect };
}

async function parseDocx(filePath) {
  const result = await mammoth.extractRawText({ path: filePath });
  const lines = result.value.split('\n').map(l => l.trim()).filter(l => l.length > 0);

  const questions = [];
  let currentQuestion = null;
  let currentAnswers = []; // масив raw parts
  let autoIdx = 0;

  function saveQuestion() {
    if (!currentQuestion || currentAnswers.length === 0) {
      currentQuestion = null;
      currentAnswers = [];
      autoIdx = 0;
      return;
    }

    const answers = currentAnswers.map((part, i) => makeAnswer(part, i));
    const hasCorrect = answers.some(a => a.correct);

    if (hasCorrect) {
      questions.push({
        id: questions.length + 1,
        question: currentQuestion,
        answers
      });
    }

    currentQuestion = null;
    currentAnswers = [];
    autoIdx = 0;
  }

  for (const line of lines) {
    if (isQuestion(line)) {
      // Зберігаємо попереднє питання і починаємо нове
      saveQuestion();
      currentQuestion = line;
    } else if (currentQuestion !== null) {
      // Це рядок відповіді
      const parts = extractAnswerParts(line);
      currentAnswers.push(...parts);
    }
    // Рядки до першого питання (заголовки) — ігноруємо
  }

  saveQuestion();
  return questions;
}

async function main() {
  const docxPath = path.join(__dirname, DOCX_FILE);
  const jsonPath = path.join(__dirname, JSON_FILE);

  if (!fs.existsSync(docxPath)) {
    console.error(`Помилка: файл не знайдено: ${docxPath}`);
    process.exit(1);
  }

  console.log(`Читаю: ${DOCX_FILE}`);

  try {
    const questions = await parseDocx(docxPath);

    const total = questions.length;
    const answerCounts = questions.map(q => q.answers.length);
    const avg = (answerCounts.reduce((a, b) => a + b, 0) / total).toFixed(1);
    const singles = answerCounts.filter(c => c === 1).length;
    const fives = answerCounts.filter(c => c >= 5).length;

    console.log(`Знайдено питань: ${total}`);
    console.log(`Середня кількість варіантів: ${avg}`);
    console.log(`Питань з 5+ варіантами: ${fives}`);
    console.log(`Питань з 1 варіантом (можлива помилка): ${singles}`);

    fs.writeFileSync(jsonPath, JSON.stringify(questions, null, 2), 'utf-8');
    console.log(`\nЗбережено: ${JSON_FILE}`);

    console.log('\n--- Перші 3 питання для перевірки ---');
    questions.slice(0, 3).forEach(q => {
      console.log(`\n[${q.id}] ${q.question}`);
      q.answers.forEach(a => {
        const mark = a.correct ? ' <-- ПРАВИЛЬНА' : '';
        console.log(`  ${a.letter}. ${a.text.slice(0, 90)}${mark}`);
      });
    });

    console.log('\n--- Питання 10-12 ---');
    questions.slice(9, 12).forEach(q => {
      console.log(`\n[${q.id}] ${q.question}`);
      q.answers.forEach(a => {
        const mark = a.correct ? ' <-- ПРАВИЛЬНА' : '';
        console.log(`  ${a.letter}. ${a.text.slice(0, 90)}${mark}`);
      });
    });

  } catch (err) {
    console.error('Помилка парсингу:', err);
    process.exit(1);
  }
}

main();
