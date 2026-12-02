// Optional: turn a submission into a newsletter-ready article draft with the Claude API.
import { config } from '../config.js';

export const draftingEnabled = () => Boolean(config.drafting.apiKey);

export async function draftArticle(s) {
  const prompt = `You are the editor of a monthly community newsletter. Rewrite the contributor's submission below into a polished article.

Rules:
- Keep every fact, name, date and place exactly as given. Do not invent quotes, numbers or details.
- 250-450 words, warm and clear, short paragraphs.
- Start with a headline on the first line (no "Headline:" label), then a one-sentence standfirst, then the body.
- After the body, list suggested photo captions as "Photo 1: ...", using the contributor's captions, tidied up.

Section: ${s.section}
Contributor's headline: ${s.title}
Event date: ${s.eventDate}
Location: ${s.location}
Contributor: ${s.contributorName}

Story:
${s.story}

Photos:
${s.photos.map((p, i) => `Photo ${i + 1}: ${p.caption} (People: ${(p.people || []).join(', ') || 'none named'}; Credit: ${p.credit})`).join('\n')}`;

  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': config.drafting.apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: config.drafting.model,
      max_tokens: 2000,
      messages: [{ role: 'user', content: prompt }],
    }),
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Claude API error ${res.status}: ${body.slice(0, 300)}`);
  }
  const data = await res.json();
  const text = data.content.filter((c) => c.type === 'text').map((c) => c.text).join('\n').trim();
  const [first, ...rest] = text.split('\n');
  return { title: first.replace(/^#+\s*/, '').trim() || s.title, body: rest.join('\n').trim() };
}
