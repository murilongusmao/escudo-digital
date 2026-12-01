/**
 * ============================================================================
 * CLOUDFLARE PAGES FUNCTION / WORKER — /api/analyze
 * Suporta análise de TEXTO e PRINT DE TELA (imagem base64) usando:
 * 1) Cloudflare Workers AI (Llama 3.2 Vision / Llama 3.1)
 * 2) Google Gemini 2.5 Flash Multimodal (via GEMINI_API_KEY)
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
    const text = (body.text || '').trim().slice(0, 3000);
    const category = body.category || 'auto';
    const channel = body.channel || 'Qualquer canal';
    const heuristicScore = typeof body.heuristicScore === 'number' ? body.heuristicScore : 50;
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

    const systemPrompt = `Você é o motor de IA de cibersegurança do aplicativo brasileiro "Escudo Digital".
Sua missão é proteger cidadãos contra golpes de PIX, links falsos (phishing), arquivos com vírus (.apk, .exe), falsas centrais de banco, falsos parentes no WhatsApp, comprovantes adulterados e lojas falsas no Instagram.
Responda SEMPRE em JSON puro com o formato:
{
  "riskScore": 0 a 100,
  "aiVerdict": "Explicação curta, acolhedora e direta em português (máximo 3 frases) explicando o risco encontrado.",
  "extraTip": {
    "title": "Título curto da recomendação principal",
    "desc": "Orientação prática do que a pessoa deve fazer agora para não cair no golpe."
  }
}`;

    const userPrompt = `Categoria: ${category} | Score Heurístico Preliminar: ${heuristicScore}%
${imageBase64 ? 'O usuário anexou um PRINT DE TELA. Analise tanto o texto quanto indícios visuais de fraude (comprovante adulterado, tela falsa de banco, selo falso, etc.).' : ''}
Conteúdo textual (digitado ou lido via OCR):
"""
${text || '(Apenas imagem/print enviado)'}
"""`;

    // 1. Cloudflare Workers AI (env.AI)
    if (context.env && context.env.AI) {
      // 1a. Se houver print anexado, tenta modelo multimodal de visão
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
            max_tokens: 350,
            temperature: 0.2
          });

          const rawVision = visionResp?.response || '';
          const jsonMatch = rawVision.match(/\{[\s\S]*\}/);
          if (jsonMatch) {
            const parsed = JSON.parse(jsonMatch[0]);
            return new Response(
              JSON.stringify({
                riskScore: parsed.riskScore,
                aiVerdict: parsed.aiVerdict,
                extraTip: parsed.extraTip,
                engine: 'Cloudflare Workers AI (Llama 3.2 Vision)'
              }),
              { status: 200, headers: CORS_HEADERS }
            );
          }
        } catch (_) {
          // Cai para o modelo textual usando o texto OCR
        }
      }

      if (text) {
        const aiResp = await context.env.AI.run('@cf/meta/llama-3.1-8b-instruct', {
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt }
          ],
          max_tokens: 350,
          temperature: 0.2
        });

        const rawText = aiResp?.response || '';
        const jsonMatch = rawText.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          const parsed = JSON.parse(jsonMatch[0]);
          return new Response(
            JSON.stringify({
              riskScore: parsed.riskScore,
              aiVerdict: parsed.aiVerdict,
              extraTip: parsed.extraTip,
              engine: 'Cloudflare Workers AI (Llama 3.1)'
            }),
            { status: 200, headers: CORS_HEADERS }
          );
        }
      }
    }

    // 2. Google Gemini API Multimodal (GEMINI_API_KEY)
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
          generationConfig: { responseMimeType: 'application/json', temperature: 0.2 }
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
              aiVerdict: parsed.aiVerdict,
              extraTip: parsed.extraTip,
              engine: imageBase64
                ? 'Cloudflare Edge + Gemini Vision AI'
                : 'Cloudflare Edge + Google Gemini AI'
            }),
            { status: 200, headers: CORS_HEADERS }
          );
        }
      }
    }

    // 3. Resposta Edge padrão quando nenhum binding de nuvem está ativo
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
