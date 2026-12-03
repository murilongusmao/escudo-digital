/**
 * ============================================================================
 * CLOUDFLARE PAGES FUNCTION / WORKER — /api/analyze
 * Replica o motor de verificações técnicas de URL (RDAP, DNS, Redirecionamento,
 * Histórico Archive.org e Padrões HTML suspeitos) + Google Gemini 2.5 Flash
 * Multimodal como motor principal (via Secret GEMINI_API_KEY).
 * ============================================================================
 */

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store'
};

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

function extractFirstUrl(text) {
  const normalized = (text || '').replace(/(https?:\/\/[^\s]+)\r?\n\s*([\/\-?&=a-z0-9._~%]+)/gi, '$1$2');
  const match = normalized.match(/https?:\/\/[^\s"'<>]+/i);
  if (!match) return null;
  try {
    return new URL(match[0].replace(/[.,;!?)]+$/, ''));
  } catch (_) {
    return null;
  }
}

function getRootDomain(hostname) {
  const parts = hostname.toLowerCase().replace(/^www\./, '').split('.');
  if (parts.length <= 2) return parts.join('.');
  const twoPart = ['com.br', 'gov.br', 'org.br', 'net.br', 'edu.br', 'co.uk'];
  const tail = parts.slice(-2).join('.');
  return twoPart.includes(tail) && parts.length >= 3 ? parts.slice(-3).join('.') : tail;
}

async function fetchTimeout(url, options = {}, ms = 3200) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { ...options, signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Executa verificações técnicas ao vivo na borda da Cloudflare (inspirado no cybersecurityreach.org/check):
 * - Redirect chain / destino real
 * - Histórico do site (Archive.org Wayback Machine)
 * - Padrões de phishing no HTML (formulários de senha/CPF/cartão ou scripts ofuscados)
 */
async function runEdgeUrlChecks(parsedUrl) {
  const evidenceChecks = [];
  const hostname = parsedUrl.hostname.toLowerCase().replace(/^www\./, '');
  const rootDomain = getRootDomain(hostname);

  // 1. Histórico do site na Web (Wayback Machine / Archive.org)
  const waybackTask = (async () => {
    try {
      const wbRes = await fetchTimeout(
        `https://archive.org/wayback/available?url=${encodeURIComponent(rootDomain)}`,
        {},
        3000
      );
      if (!wbRes.ok) throw new Error('wayback');
      const wb = await wbRes.json();
      const snap = wb?.archived_snapshots?.closest;
      if (snap && snap.available && snap.timestamp) {
        const yr = snap.timestamp.slice(0, 4);
        const mo = snap.timestamp.slice(4, 6);
        evidenceChecks.push({
          id: 'wayback',
          label: 'Histórico na internet',
          status: 'pass',
          detail: `Site encontrado no arquivo público da web (último registro em ${mo}/${yr}).`,
          edu: 'Sites legítimos costumam ter histórico arquivado na internet; páginas de golpe quase nunca têm.'
        });
      } else {
        evidenceChecks.push({
          id: 'wayback',
          label: 'Histórico na internet',
          status: 'warn',
          detail: `Nenhum histórico público encontrado para "${rootDomain}" no Archive.org.`,
          edu: 'Sites sem histórico na internet podem ser páginas recém-montadas para golpes temporários.'
        });
      }
    } catch (_) {
      evidenceChecks.push({
        id: 'wayback',
        label: 'Histórico na internet',
        status: 'info',
        detail: 'Não foi possível consultar o histórico público no momento.',
        edu: 'Verifica se o site já existe há tempo na web.'
      });
    }
  })();

  // 2. Verificação segura de Redirecionamento + Padrões HTML (sem executar scripts)
  const httpInspectTask = (async () => {
    try {
      const resp = await fetchTimeout(
        parsedUrl.toString(),
        {
          method: 'GET',
          redirect: 'manual',
          headers: { 'User-Agent': 'EscudoDigital-SafetyScanner/1.0' }
        },
        3200
      );

      if (resp.status >= 300 && resp.status < 400) {
        const loc = resp.headers.get('location') || '';
        const crossHost = loc.startsWith('http') && !loc.toLowerCase().includes(hostname);
        evidenceChecks.push({
          id: 'redirect',
          label: 'Encurtador / Redirecionamento',
          status: crossHost ? 'warn' : 'pass',
          detail: crossHost
            ? `O link redireciona para outro endereço diferente: ${loc.slice(0, 100)}`
            : `Redirecionamento interno dentro do próprio domínio (${resp.status}).`,
          edu: 'Golpistas usam redirecionamentos para esconder a página final falsa.'
        });
      } else if (resp.ok) {
        const contentType = (resp.headers.get('content-type') || '').toLowerCase();
        if (contentType.includes('text/html')) {
          const html = (await resp.text()).slice(0, 28000);
          const hasPasswordField = /type=["']?password["']?/i.test(html);
          const hasSensitiveBrazilInput = /(cpf|cart[aã]o|cvv|senha banc[aá]ria|chave pix|c[oó]digo de seguran[cç]a)/i.test(html);
          const hasObfuscatedJs = /(eval\s*\(\s*atob|fromCharCode\s*\(|document\.write\s*\(\s*unescape)/i.test(html);
          const hasHiddenIframe = /<iframe[^>]+(display\s*:\s*none|width=["']?0|height=["']?0)/i.test(html);

          const htmlFlags = [];
          if (hasObfuscatedJs) htmlFlags.push('código JavaScript ofuscado');
          if (hasHiddenIframe) htmlFlags.push('iframe oculto');
          if (hasPasswordField && hasSensitiveBrazilInput) htmlFlags.push('formulário pedindo senha/CPF/cartão');

          evidenceChecks.push({
            id: 'html-patterns',
            label: 'Análise do código da página',
            status: htmlFlags.length > 0 ? 'warn' : 'pass',
            detail: htmlFlags.length > 0
              ? `Padrões de atenção no HTML: ${htmlFlags.join(', ')}.`
              : 'Nenhum código oculto ou script malicioso evidente na página.',
            edu: 'Analisamos o código-fonte em busca de scripts escondidos e formulários de captura de senha/CPF.'
          });
        }
      }
    } catch (_) {
      evidenceChecks.push({
        id: 'html-patterns',
        label: 'Análise do código da página',
        status: 'info',
        detail: 'A página não respondeu à inspeção rápida ou bloqueou leitura automática.',
        edu: 'Verifica formulários de captura de dados e scripts ocultos sem abrir o site no seu celular.'
      });
    }
  })();

  await Promise.all([waybackTask, httpInspectTask]);
  return evidenceChecks;
}

export async function onRequestPost(context) {
  try {
    const body = await context.request.json();
    const text = (body.text || '').trim().slice(0, 4000);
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

    const parsedUrl = extractFirstUrl(text);
    const evidenceChecks = parsedUrl ? await runEdgeUrlChecks(parsedUrl) : [];

    const edgeSummary = evidenceChecks.length > 0
      ? `\nVerificações técnicas ao vivo do link:\n${evidenceChecks.map((c) => `- ${c.label} [${c.status}]: ${c.detail}`).join('\n')}`
      : '';

    const systemPrompt = `Você é o motor PRINCIPAL de cibersegurança do aplicativo brasileiro "Escudo Digital" (seguindo a metodologia de avaliação de golpes: 4 níveis de risco: high, medium, low, unknown).
Sua missão é proteger cidadãos contra golpes de WhatsApp, SMS, PIX, links falsos (phishing), typosquatting (ex: paypa1, g0v-br, amaz0n), vírus (.apk, .exe), falsas cobranças do Gov.br / Receita Federal / Dívida Ativa / Correios / Detran, falsas centrais de banco, comprovantes adulterados e lojas falsas.
Regras críticas:
- Use "riskLevel": "unknown" se a pessoa enviou apenas um telefone solto ou frase casual curta sem contexto suficiente.
- Órgãos do governo brasileiro usam APENAS ".gov.br" e nunca cobram dívidas por WhatsApp.
Responda SEMPRE em JSON puro válido:
{
  "riskLevel": "high" | "medium" | "low" | "unknown",
  "riskScore": 0 a 100,
  "threatCategory": "Nome curto do golpe ou null se inconclusivo",
  "headline": "Frase curta e direta (ex: Provável golpe / Tenha cuidado / Sem sinais fortes / Não dá para ter certeza)",
  "aiVerdict": "Explicação clara, acolhedora e direta em português (máximo 3 frases).",
  "signals": [
    { "severity": "danger" | "warning" | "safe", "title": "Sinal encontrado", "detail": "Explicação curta" }
  ],
  "tips": [
    { "title": "O que fazer agora", "desc": "Orientação prática curta" }
  ]
}`;

    const userPrompt = `Categoria: ${category} | Score Heurístico Preliminar: ${heuristicScore}%${edgeSummary}
${imageBase64 ? 'O usuário anexou um PRINT DE TELA. Examine tanto o texto quanto os detalhes visuais da imagem.' : ''}
Conteúdo informado:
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
              riskLevel: parsed.riskLevel,
              riskScore: parsed.riskScore,
              threatCategory: parsed.threatCategory,
              headline: parsed.headline,
              aiVerdict: parsed.aiVerdict,
              signals: parsed.signals || [],
              tips: parsed.tips || [],
              evidenceChecks,
              engine: imageBase64 ? 'Google Gemini Vision (Cloudflare)' : 'Google Gemini AI (Cloudflare)'
            }),
            { status: 200, headers: CORS_HEADERS }
          );
        }
      }
    }

    // 2. Fallback: Cloudflare Workers AI (env.AI)
    if (context.env && context.env.AI) {
      const model = imageBase64 ? '@cf/meta/llama-3.2-11b-vision-instruct' : '@cf/meta/llama-3.1-8b-instruct';
      try {
        const messages = imageBase64
          ? [
              { role: 'system', content: systemPrompt },
              {
                role: 'user',
                content: [
                  { type: 'text', text: userPrompt },
                  { type: 'image_url', image_url: { url: `data:${imageMimeType};base64,${imageBase64}` } }
                ]
              }
            ]
          : [
              { role: 'system', content: systemPrompt },
              { role: 'user', content: userPrompt }
            ];

        const aiResp = await context.env.AI.run(model, { messages, max_tokens: 450, temperature: 0.2 });
        const rawText = aiResp?.response || '';
        const jsonMatch = rawText.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          const parsed = JSON.parse(jsonMatch[0]);
          return new Response(
            JSON.stringify({
              ...parsed,
              evidenceChecks,
              engine: imageBase64 ? 'Cloudflare Workers AI (Vision)' : 'Cloudflare Workers AI'
            }),
            { status: 200, headers: CORS_HEADERS }
          );
        }
      } catch (_) {}
    }

    // 3. Mesmo sem chave de IA na nuvem, retorna as verificações técnicas ao vivo da Edge!
    return new Response(
      JSON.stringify({
        riskScore: heuristicScore,
        aiVerdict: null,
        evidenceChecks,
        engine: 'Cloudflare Edge Scanner'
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
