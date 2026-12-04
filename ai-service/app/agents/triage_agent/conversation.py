"""Online symptom chat.

The scripted buttons stay in ``next_chat_turn`` for when Groq is down.
When Groq is up, this asks a follow-up about the problem the patient
already described and offers replies to that question. A bad model
reply returns None so the caller can use the scripted tree.
"""
from __future__ import annotations

import json
import logging
import re

from ...services import llm
from .agent import (
    ONSET_KEY_BY_CAT,
    SEV_KEY_BY_CAT,
    build_fallback_general,
    build_result,
    extract_answers,
    merge_answers,
    next_chat_turn,
    patient_texts,
)
from .lexicon import detect_categories
from .types import PatientContext

logger = logging.getLogger('medassist-ai.conversation')

_MAX_PATIENT_LINES = 4
_GENERIC = {
    'fever',
    'headache',
    'cough',
    'chest pain',
    'stomach pain',
    'i have a fever',
    'i have a headache',
    'i have a cough',
    'i have chest pain',
    'i have stomach pain',
}
_BLOCKED = ('diagnos', 'prescri', 'paracetamol', 'ibuprofen', 'antibiotic', 'tablet', 'medicine')
_SEVERITY = {'mild': 'little', 'moderate': 'medium', 'severe': 'severe'}
_DURATION = {'today': 'today', 'days': 'days_2_3', 'week': 'week_more'}

_SYSTEM = (
    'You are a clinic chat continuing a symptom check. '
    'You do not diagnose and you do not name a medicine. '
    'The patient lines are everything they have said, in order. '
    'Use those details. Do not ask them to pick a body category. '
    'Once they have named a problem, do not offer Fever, Headache, Cough, Chest pain, or Stomach pain. '
    'Return one JSON object and nothing else, with this shape: '
    '{"action":"ask","text":"...","suggestions":["...","...","..."],'
    '"severity":"unclear","duration":"unclear"}. '
    'action is ask or finish. '
    'When action is ask, text is one or two short sentences that respond to what they said '
    'and end with one question about a missing detail of THIS problem, such as how bad it is, '
    'how long it has lasted, or one danger sign that fits it. '
    'suggestions are 3 short answers to that question, in the patient\'s words. They are not questions. '
    'severity is mild, moderate, severe, or unclear, taken only from what they said. '
    'duration is today, days, week, or unclear, taken only from what they said. '
    'Use finish only when you already know how bad it is and how long it has lasted. '
    'The finish text is two short sentences of care guidance with no question and no medicine.'
)

_SIMPLE = ' Use very easy words.'


def live_turn(
    messages: list[dict],
    answers: list[dict] | None = None,
    patient: dict | None = None,
    simple: bool = False,
) -> dict | None:
    """A conversational turn, or None when the scripted tree should run."""
    texts = patient_texts(messages)
    if not texts:
        return None

    scripted = next_chat_turn(messages, answers or [], patient, simple)
    triage = scripted.get('triage') if scripted.get('type') == 'result' else None
    if isinstance(triage, dict) and triage.get('emergency_flag'):
        return scripted

    if len(texts) >= _MAX_PATIENT_LINES:
        if scripted.get('type') == 'result':
            return scripted
        return _result_from(messages, answers or [], patient, simple)

    data = _ask_model(texts, patient, simple)
    if data is None:
        return None
    if data['action'] == 'finish':
        return _result_from(messages, answers or [], patient, simple, data=data, closing=data['text'])
    return _question(data)


def _ask_model(texts: list[str], patient: dict | None, simple: bool) -> dict | None:
    context = _context(patient)
    lines = '\n'.join(f'Patient: {text}' for text in texts[-8:])
    system = _SYSTEM + (_SIMPLE if simple else '')
    try:
        raw = llm.chat_completion(
            system=system,
            user=f'Patient context: {context}\n\n{lines}',
            temperature=0.3,
            max_tokens=500,
            timeout=12,
            json_mode=True,
        )
    except Exception as exc:
        logger.warning('Live symptom chat kept the scripted tree: %s', exc.__class__.__name__)
        return None
    return _validated(raw, texts)


def _validated(raw: str, texts: list[str]) -> dict | None:
    payload = _parse_json(raw)
    if payload is None:
        return None
    action = str(payload.get('action') or '').strip().lower()
    text = _sentence(payload.get('text'))
    suggestions = _suggestions(payload.get('suggestions'), texts)
    severity = str(payload.get('severity') or 'unclear').strip().lower()
    duration = str(payload.get('duration') or 'unclear').strip().lower()
    if severity not in _SEVERITY and severity != 'unclear':
        severity = 'unclear'
    if duration not in _DURATION and duration != 'unclear':
        duration = 'unclear'
    if not text or _blocked(text):
        return None

    ready = severity in _SEVERITY and duration in _DURATION
    if action == 'finish':
        if not ready and len(texts) < 3:
            if '?' in text and suggestions:
                action = 'ask'
            else:
                return None
        elif '?' in text:
            return None
    elif action == 'ask':
        if '?' not in text or not suggestions:
            return None
    else:
        return None

    return {
        'action': action,
        'text': text,
        'suggestions': suggestions,
        'severity': severity,
        'duration': duration,
    }


def _question(data: dict) -> dict:
    options = []
    for index, suggestion in enumerate(data['suggestions'], start=1):
        options.append({
            'id': f's{index}',
            'key': f'reply.s{index}',
            'text': suggestion,
            'emoji': '',
        })
    return {
        'type': 'question',
        'done': False,
        'question': {
            'id': 'live',
            'key': 'live',
            'text': data['text'],
            'rephrased': False,
            'options': options,
        },
    }


def _result_from(
    messages: list[dict],
    answers: list[dict],
    patient: dict | None,
    simple: bool,
    data: dict | None = None,
    closing: str = '',
) -> dict:
    texts = patient_texts(messages)
    cats = detect_categories(texts)
    person = PatientContext(
        age=patient.get('age') if patient else None,
        gender=patient.get('gender') if patient else None,
        existing_conditions=patient.get('existing_conditions') if patient else None,
    )
    extra = _model_answers(data, cats) if data else []
    merged = merge_answers(list(answers) + extra, extract_answers(texts, cats))
    if not cats:
        triage = build_fallback_general(simple)
    else:
        triage = build_result(cats, merged, texts, person, simple)
    if closing and not triage.get('emergency_flag') and not _blocked(closing):
        triage['reason'] = closing
    return {'type': 'result', 'triage': triage}


def _model_answers(data: dict | None, cats: list[str]) -> list[dict]:
    if not data:
        return []
    severity = _SEVERITY.get(str(data.get('severity') or ''))
    duration = _DURATION.get(str(data.get('duration') or ''))
    out = []
    for cat in cats:
        if severity and cat in SEV_KEY_BY_CAT:
            out.append({'key': SEV_KEY_BY_CAT[cat], 'answer': severity})
        if duration and cat in ONSET_KEY_BY_CAT:
            out.append({'key': ONSET_KEY_BY_CAT[cat], 'answer': duration})
    return out


def _context(patient: dict | None) -> str:
    if not patient:
        return 'Not provided'
    bits = []
    age = patient.get('age')
    if isinstance(age, int):
        bits.append(f'age {age}')
    conditions = patient.get('existing_conditions') or []
    if conditions:
        bits.append('conditions: ' + ', '.join(str(item) for item in conditions[:6]))
    return '; '.join(bits) or 'Not provided'


def _parse_json(raw: str) -> dict | None:
    text = raw.strip()
    text = re.sub(r'^```(?:json)?\s*|\s*```$', '', text, flags=re.IGNORECASE)
    start = text.find('{')
    end = text.rfind('}')
    if start < 0 or end <= start:
        return None
    try:
        payload = json.loads(text[start:end + 1])
    except json.JSONDecodeError:
        return None
    return payload if isinstance(payload, dict) else None


def _sentence(value: object) -> str:
    text = ' '.join(str(value or '').replace('\n', ' ').split()).strip().strip('"').strip("'")
    if len(text) < 12 or len(text) > 420:
        return ''
    return text


def _suggestions(value: object, texts: list[str]) -> list[str]:
    if not isinstance(value, list):
        return []
    seen: set[str] = set()
    out: list[str] = []
    for item in value:
        text = ' '.join(str(item or '').replace('\n', ' ').split()).strip()
        key = text.lower().strip(' .')
        if not text or key in seen or '?' in text or len(text) < 3 or len(text) > 80:
            continue
        if _blocked(text):
            continue
        seen.add(key)
        out.append(text)
        if len(out) == 4:
            break
    if len(out) < 2:
        return []
    named = bool(detect_categories(texts))
    generic = sum(1 for item in out if item.lower().strip(' .') in _GENERIC)
    if named and generic >= 2:
        return []
    return out


def _blocked(text: str) -> bool:
    lowered = text.lower()
    return any(word in lowered for word in _BLOCKED)
