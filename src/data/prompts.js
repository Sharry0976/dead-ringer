(function (root) {
  'use strict';

  const PROMPTS = [
    { id: 'q01', text: 'What is your alibi for the last 10 minutes?' },
    { id: 'q02', text: 'If you didn’t do it, who in this room looks the most suspicious right now and why?' },
    { id: 'q03', text: 'What was the last thing you said to the victim?' },
    { id: 'q04', text: 'Give me a one-word defense of your innocence.' },
    { id: 'q05', text: 'Look me in the eyes and tell me why I shouldn’t arrest you right now.' },
    { id: 'q06', text: 'Where were you when the lights went out?' },
    { id: 'q07', text: 'What is the victim’s worst habit?' },
    { id: 'q08', text: 'Describe the Killer in one word.' },
    { id: 'q09', text: 'Who here has been unusually quiet—or way too talkative—this round?' },
    { id: 'q10', text: 'If you were the Killer, how would you try to frame someone else in this room?' },
    { id: 'q11', text: 'Who was acting the most nervous right before the phone was passed?' },
    { id: 'q12', text: 'Pick one person in this room you’d trust with your life right now, and explain why.' },
    { id: 'q13', text: 'What were your hands doing right before the crime happened?' },
    { id: 'q14', text: 'Without naming names, what is the biggest red flag in someone’s answer so far?' },
    { id: 'q15', text: 'In 5 seconds or less: why are you definitely NOT the Killer?' },
    { id: 'q16', text: 'Who in this circle would make the most convincing liar, and why?' },
    { id: 'q17', text: 'If the victim could speak for 3 seconds right now, whose name would they say?' },
    { id: 'q18', text: 'Did you hear or notice anything strange while the device was going around?' }
  ];

  root.DeadRinger = root.DeadRinger || {};
  root.DeadRinger.PROMPTS = PROMPTS;
})(typeof window !== 'undefined' ? window : globalThis);
