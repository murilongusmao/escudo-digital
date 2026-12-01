/**
 * ============================================================================
 * CLOUDFLARE PAGES FUNCTION / WORKER — /api/analyze
 * Prioriza Google Gemini 2.5 Flash Multimodal (via secret GEMINI_API_KEY
 * configurado com segurança na Cloudflare — nunca exposto no navegador!)
 * e mantém fallback para Cloudflare Workers AI.
 * ============================================================================
 */

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Content-Type': 'application/json; charset=utf-8'
};

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

export async function onRequestPost(context) {
  try {
    const body = await context.request.json();
    const text = (body.text || '').trim().slice(0, 3500);
    const category = body.category || 'auto';
    const heuristicScore = typeof body.heuristicScore === 'number' ? body.heuristicScore : 0;
    const imageBase64 = typeof body.imageBase64 === 'string' && body.imageBase64.length < 4_500_000
      ? body.imageBase64
      : null;
    const imageMimeType = body.imageMimeType || 'image/jpeg';

    if (!text && !imageBase64) {
      return new Response(
        JSON.stringify({ error: 'Envie um texto ou print para análise.' }),
        { status: 400, headers: CORS_HEADERS }
      );
    }

    const systemPrompt = `Você é o motor PRINCIPAL de cibersegurança do aplicativo brasileiro "Escudo Digital".
Sua missão é proteger cidadãos brasileiros contra golpes de WhatsApp, SMS, PIX, links falsos (phishing), arquivos com vírus (.apk, .exe), falsas cobranças do Gov.br / Receita Federal / Dívida Ativa / Programa Regularize / Correios / Detran, falsas centrais de banco, comprovantes adulterados e lojas falsas em redes sociais.
Regras críticas de detecção:
- Órgãos do governo brasileiro usam APENAS domínios terminados em ".gov.br" e NUNCA cobram dívidas ou ameaçam bloqueio de contas por WhatsApp.
- Contas comerciais recém-cadastradas no WhatsApp se passando por governo ou banco são golpe.
Responda SEMPRE em JSON puro válido:
{
  "riskScore": 0 a 100,
  "threatCategory": "Nome curto do golpe ou verificação",
  "headline": "Frase direta de 1 linha com o veredito",
  "aiVerdict": "Explicação clara, acolhedora e direta em português (máximo 3 frases) sobre o risco encontrado.",
  "signals": [
    { "severity": "danger" | "warning" | "safe", "title": "Sinal identificado", "detail": "Explicação curta" }
  ],
  "tips": [
    { "title": "O que fazer agora", "desc": "Orientação prática curta" }
  ]
}`;

    const userPrompt = `Categoria: ${category} | Score Heurístico Preliminar: ${heuristicScore}%
${imageBase64 ? 'O usuário enviou um PRINT DE TELA. Examine tanto o texto quanto os detalhes visuais da imagem (logotipo, conta comercial recente, URL falsa, layout).' : ''}
Texto fornecido/OCR:
"""
${text || '(Apenas imagem/print enviado)'}
"""`;

    // 1. PRIORIDADE: Google Gemini 2.5 Flash Multimodal (via Secret GEMINI_API_KEY na Cloudflare)
    if (context.env && context.env.GEMINI_API_KEY) {
      const parts = [{ text: `${systemPrompt}\n\n${userPrompt}` }];
      if (imageBase64) {
        parts.push({
          inlineData: {
            mimeType: imageMimeType,
            data: imageBase64
          }
        });
      }

      const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${context.env.GEMINI_API_KEY}`;
      const gRes = await fetch(geminiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts }],
          generationConfig: { responseMimeType: 'application/json', temperature: 0.15 }
        })
      });

      if (gRes.ok) {
        const gData = await gRes.json();
        const replyText = gData?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (replyText) {
          const parsed = JSON.parse(replyText);
          return new Response(
            JSON.stringify({
              riskScore: parsed.riskScore,
              threatCategory: parsed.threatCategory,
              headline: parsed.headline,
              aiVerdict: parsed.aiVerdict,
              signals: parsed.signals || [],
              tips: parsed.tips || [],
              engine: imageBase64 ? 'Google Gemini Vision (Cloudflare)' : 'Google Gemini AI (Cloudflare)'
            }),
            { status: 200, headers: CORS_HEADERS }
          );
        }
      }
    }

    // 2. Fallback: Cloudflare Workers AI (env.AI)
    if (context.env && context.env.AI) {
      if (imageBase64) {
        try {
          const visionResp = await context.env.AI.run('@cf/meta/llama-3.2-11b-vision-instruct', {
            messages: [
              { role: 'system', content: systemPrompt },
              {
                role: 'user',
                content: [
                  { type: 'text', text: userPrompt },
                  { type: 'image_url', image_url: { url: `data:${imageMimeType};base64,${imageBase64}` } }
                ]
              }
            ],
            max_tokens: 450,
            temperature: 0.2
          });

          const rawVision = visionResp?.response || '';
          const jsonMatch = rawVision.match(/\{[\s\S]*\}/);
          if (jsonMatch) {
            const parsed = JSON.parse(jsonMatch[0]);
            return new Response(
              JSON.stringify({
                ...parsed,
                engine: 'Cloudflare Workers AI (Llama 3.2 Vision)'
              }),
              { status: 200, headers: CORS_HEADERS }
            );
          }
        } catch (_) {}
      }

      if (text) {
        const aiResp = await context.env.AI.run('@cf/meta/llama-3.1-8b-instruct', {
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt }
          ],
          max_tokens: 450,
          temperature: 0.2
        });

        const rawText = aiResp?.response || '';
        const jsonMatch = rawText.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          const parsed = JSON.parse(jsonMatch[0]);
          return new Response(
            JSON.stringify({
              ...parsed,
              engine: 'Cloudflare Workers AI (Llama 3.1)'
            }),
            { status: 200, headers: CORS_HEADERS }
          );
        }
      }
    }

    // 3. Resposta padrão quando nenhuma chave de nuvem está configurada
    return new Response(
      JSON.stringify({
        riskScore: heuristicScore,
        aiVerdict: null,
        engine: 'Cloudflare Edge Heuristic Engine'
      }),
      { status: 200, headers: CORS_HEADERS }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: 'Falha ao processar requisição na Edge Function.' }),
      { status: 500, headers: CORS_HEADERS }
    );
  }
}
