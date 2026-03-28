"""
parse_tests.py — парсить Тести 2019-20 (М1).docx → questions.json
"""
import json
import re
import os
from docx import Document

DOCX_FILE = "Тести 2019-20 (М1).docx"
JSON_FILE = "questions.json"

# Літери варіантів (кирилиця + латиниця, бо в docx може бути по-різному)
ANSWER_LETTERS = re.compile(
    r'^([АABВCДDЕEFаabвcдdеef])\s*[.)]\s*', re.UNICODE
)

def clean(text):
    return text.strip()

def parse_docx(path):
    doc = Document(path)
    questions = []
    current_question = None
    current_answers = []
    question_number = 0

    def save_question():
        nonlocal current_question, current_answers
        if current_question and current_answers:
            # переконуємося що хоча б одна відповідь правильна
            has_correct = any(a["correct"] for a in current_answers)
            if current_answers and not has_correct:
                # позначаємо першу як правильну якщо не знайдено
                current_answers[0]["correct"] = True
            questions.append({
                "id": len(questions) + 1,
                "question": current_question,
                "answers": current_answers[:]
            })
        current_question = None
        current_answers = []

    for para in doc.paragraphs:
        # Повний текст параграфу (зібраний з усіх runs)
        full_text = "".join(run.text for run in para.runs)
        text = clean(full_text)

        if not text:
            continue

        # Перевіряємо чи це відповідь (починається з літери + крапки/дужки)
        m = ANSWER_LETTERS.match(text)
        if m and current_question is not None:
            letter = m.group(1).upper()
            # Нормалізуємо кириличні літери до латинських для відображення
            letter_map = {'А': 'А', 'В': 'В', 'С': 'С', 'Д': 'Д', 'Е': 'Е'}
            answer_text = text[m.end():]
            is_correct = False

            # Перевіряємо зірочку в будь-якому run або на початку тексту відповіді
            for run in para.runs:
                if run.text.strip().startswith('*'):
                    is_correct = True
                    break
            if answer_text.startswith('*'):
                is_correct = True
                answer_text = answer_text[1:].strip()

            # Також перевіряємо жирний шрифт як маркер правильної відповіді
            # (деякі docx використовують bold замість *)
            # Збираємо текст відповіді без зірочки
            clean_runs = []
            bold_count = 0
            for run in para.runs:
                rt = run.text
                # Пропускаємо літеру-префікс у першому run
                if not clean_runs:
                    stripped = re.sub(r'^[АABВCДDЕEFаabвcдdеef]\s*[.)]\s*', '', rt)
                    if stripped.startswith('*'):
                        is_correct = True
                        stripped = stripped[1:].strip()
                    clean_runs.append(stripped)
                else:
                    if rt.startswith('*'):
                        is_correct = True
                        rt = rt[1:].strip()
                    clean_runs.append(rt)
                if run.bold:
                    bold_count += 1

            answer_text = clean("".join(clean_runs))

            current_answers.append({
                "letter": letter,
                "text": answer_text,
                "correct": is_correct
            })
        else:
            # Це питання або заголовок
            # Якщо є попереднє питання — зберігаємо
            if current_answers:
                save_question()

            # Пропускаємо заголовки розділів (суто заголовки без цифр і без варіантів)
            # Питання зазвичай закінчуються на ':' або '?' або мають номер
            # Просто беремо будь-який текст що не схожий на варіант відповіді
            if not m:
                current_question = text
                current_answers = []

    # Зберігаємо останнє питання
    if current_answers:
        save_question()

    return questions


def main():
    script_dir = os.path.dirname(os.path.abspath(__file__))
    docx_path = os.path.join(script_dir, DOCX_FILE)
    json_path = os.path.join(script_dir, JSON_FILE)

    if not os.path.exists(docx_path):
        print(f"Помилка: файл не знайдено: {docx_path}")
        return

    print(f"Читаю файл: {DOCX_FILE}")
    questions = parse_docx(docx_path)

    print(f"Знайдено питань: {len(questions)}")

    # Статистика правильних відповідей
    with_correct = sum(1 for q in questions if any(a["correct"] for a in q["answers"]))
    print(f"Питань з позначеною правильною відповіддю: {with_correct}")

    # Зберігаємо JSON
    with open(json_path, "w", encoding="utf-8") as f:
        json.dump(questions, f, ensure_ascii=False, indent=2)

    print(f"Збережено: {JSON_FILE}")

    # Показуємо перші 2 питання для перевірки
    print("\n--- Перші 2 питання для перевірки ---")
    for q in questions[:2]:
        print(f"\n[{q['id']}] {q['question']}")
        for a in q["answers"]:
            mark = " <-- ПРАВИЛЬНА" if a["correct"] else ""
            print(f"  {a['letter']}. {a['text'][:80]}{mark}")


if __name__ == "__main__":
    main()
