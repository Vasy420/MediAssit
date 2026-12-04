import json

import pytest


def _reply(**kwargs):
    user = kwargs['user']
    if 'I can still do things' in user:
        return json.dumps({
            'action': 'finish',
            'text': 'This mild fever from today can be looked after at home unless it gets worse. Rest and drink water, and see a doctor if it lasts.',
            'suggestions': [],
            'severity': 'mild',
            'duration': 'today',
        })
    if 'This morning' in user:
        return json.dumps({
            'action': 'ask',
            'text': 'This morning is recent. How bad does the fever feel right now?',
            'suggestions': ['I can still do things', 'It is hard to get through the day', 'I feel very unwell'],
            'severity': 'unclear',
            'duration': 'today',
        })
    return json.dumps({
        'action': 'ask',
        'text': 'A fever can start quickly. When did this fever begin?',
        'suggestions': ['This morning', 'Two or three days ago', 'More than a week'],
        'severity': 'unclear',
        'duration': 'unclear',
    })


@pytest.fixture()
def live(monkeypatch):
    monkeypatch.setattr('app.routes.ai.llm.is_configured', lambda: True)
    monkeypatch.setattr('app.agents.triage_agent.conversation.llm.chat_completion', _reply)


def test_online_chat_asks_about_the_fever_and_offers_matching_replies(client, live):
    res = client.post('/ai/chat', json={
        'messages': [{'role': 'patient', 'text': 'I have a fever'}],
        'answers': [],
    })
    data = res.json()
    assert data['type'] == 'question'
    assert data['question']['id'] == 'live'
    assert data['question']['text'] == 'A fever can start quickly. When did this fever begin?'
    assert 'lead' not in data['question']
    labels = [option['text'] for option in data['question']['options']]
    assert labels == ['This morning', 'Two or three days ago', 'More than a week']
    assert all(option['key'].startswith('reply.') for option in data['question']['options'])
    assert data['question']['id'] != 'Q_fever_severity'


def test_a_reply_moves_the_online_chat_forward(client, live):
    first = client.post('/ai/chat', json={
        'messages': [{'role': 'patient', 'text': 'I have a fever'}],
        'answers': [],
    }).json()
    assert 'When did this fever begin?' in first['question']['text']

    second = client.post('/ai/chat', json={
        'messages': [
            {'role': 'patient', 'text': 'I have a fever'},
            {'role': 'patient', 'text': 'This morning'},
        ],
        'answers': [],
    }).json()
    assert second['type'] == 'question'
    assert second['question']['text'] == 'This morning is recent. How bad does the fever feel right now?'
    assert second['question']['options'][0]['text'] == 'I can still do things'


def test_online_chat_can_finish_with_home_care(client, live):
    res = client.post('/ai/chat', json={
        'messages': [
            {'role': 'patient', 'text': 'I have a fever'},
            {'role': 'patient', 'text': 'This morning'},
            {'role': 'patient', 'text': 'I can still do things'},
        ],
        'answers': [],
    })
    data = res.json()
    assert data['type'] == 'result'
    triage = data['triage']
    assert triage['care']['setting'] == 'home'
    assert triage['care']['steps']
    assert 'looked after at home' in triage['reason']
    assert 'not a medical diagnosis' in triage['disclaimer']


def test_a_bad_model_reply_keeps_the_scripted_buttons(client, monkeypatch):
    monkeypatch.setattr('app.routes.ai.llm.is_configured', lambda: True)
    monkeypatch.setattr(
        'app.agents.triage_agent.conversation.llm.chat_completion',
        lambda **_kwargs: 'not json',
    )
    res = client.post('/ai/chat', json={
        'messages': [{'role': 'patient', 'text': 'I have a fever'}],
        'answers': [],
    })
    data = res.json()
    assert data['question']['id'] == 'Q_fever_severity'
    assert data['question']['options'][0]['id'] == 'little'


def test_generic_buttons_are_rejected_once_the_problem_is_named(client, monkeypatch):
    monkeypatch.setattr('app.routes.ai.llm.is_configured', lambda: True)
    monkeypatch.setattr(
        'app.agents.triage_agent.conversation.llm.chat_completion',
        lambda **_kwargs: json.dumps({
            'action': 'ask',
            'text': 'What problem are you having today?',
            'suggestions': ['Fever', 'Headache', 'Cough'],
            'severity': 'unclear',
            'duration': 'unclear',
        }),
    )
    res = client.post('/ai/chat', json={
        'messages': [{'role': 'patient', 'text': 'I have a fever'}],
        'answers': [],
    })
    assert res.json()['question']['id'] == 'Q_fever_severity'


def test_chest_pain_with_sweating_stays_an_emergency_without_calling_the_model(client, monkeypatch):
    called = {'count': 0}

    def _boom(**_kwargs):
        called['count'] += 1
        raise AssertionError('the model should not chat through an emergency')

    monkeypatch.setattr('app.routes.ai.llm.is_configured', lambda: True)
    monkeypatch.setattr('app.agents.triage_agent.conversation.llm.chat_completion', _boom)
    res = client.post('/ai/chat', json={
        'messages': [{'role': 'patient', 'text': 'I have chest pain and I am sweating heavily'}],
        'answers': [],
    })
    data = res.json()
    assert called['count'] == 0
    assert data['type'] == 'result'
    assert data['triage']['emergency_flag'] is True
    assert data['triage']['care']['setting'] == 'emergency'


def test_an_early_finish_without_the_details_is_not_used(client, monkeypatch):
    monkeypatch.setattr('app.routes.ai.llm.is_configured', lambda: True)
    monkeypatch.setattr(
        'app.agents.triage_agent.conversation.llm.chat_completion',
        lambda **_kwargs: json.dumps({
            'action': 'finish',
            'text': 'You are fine. Go home and rest for now.',
            'suggestions': [],
            'severity': 'unclear',
            'duration': 'unclear',
        }),
    )
    res = client.post('/ai/chat', json={
        'messages': [{'role': 'patient', 'text': 'I have a fever'}],
        'answers': [],
    })
    assert res.json()['question']['id'] == 'Q_fever_severity'
