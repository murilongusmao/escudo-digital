/**
 * ============================================================================
 * ESCUDO DIGITAL — Motor de Detecção de Golpes, Vírus & Engenharia Social + IA
 * Compatível com GitHub Pages (Client-Side) e Cloudflare Pages / Workers AI
 * ============================================================================
 */

(function () {
  'use strict';

  // --- Estado da Aplicação ---
  const state = {
    category: 'auto',
    channel: 'Qualquer canal',
    aiConfig: {
      mode: localStorage.getItem('ed_ai_mode') || 'auto',
      cfEndpoint:
        localStorage.getItem('ed_cf_endpoint') ||
        (window.location.hostname.endsWith('github.io')
          ? 'https://escudo-digital.fan-gram-5bc.workers.dev/api/analyze'
          : '/api/analyze'),
      geminiKey: localStorage.getItem('ed_gemini_key') || ''
    },
    lastResult: null,
    attachedPrint: null, // { name, dataUrl, base64, mimeType, ocrText }
    history: JSON.parse(localStorage.getItem('ed_history') || '[]')
  };

  // --- Base de Conhecimento: Domínios Oficiais Confiáveis ---
  const OFFICIAL_BRANDS = [
    { name: 'Nubank', keywords: ['nubank', 'nuconta'], textKeywords: ['nubank', 'nuconta'], domains: ['nubank.com.br'] },
    { name: 'Itaú', keywords: ['itau', 'itaú'], textKeywords: ['banco itau', 'banco itaú', 'itaú unibanco'], domains: ['itau.com.br'] },
    { name: 'Bradesco', keywords: ['bradesco'], textKeywords: ['bradesco'], domains: ['bradesco.com.br', 'banco.bradesco'] },
    { name: 'Banco do Brasil', keywords: ['bancodobrasil', 'bb-'], textKeywords: ['banco do brasil'], domains: ['bb.com.br'] },
    { name: 'Caixa Econômica', keywords: ['caixa', 'caixatem'], textKeywords: ['caixa econômica', 'caixa economica', 'caixa tem'], domains: ['caixa.gov.br'] },
    { name: 'Santander', keywords: ['santander'], textKeywords: ['santander'], domains: ['santander.com.br'] },
    { name: 'Banco Inter', keywords: ['bancointer'], textKeywords: ['banco inter'], domains: ['inter.co', 'bancointer.com.br'] },
    {
      name: 'Gov.br / Receita Federal',
      keywords: ['govbr', 'portalgov', 'govofc', 'gov-br', 'govfederal', 'receita', 'pgfn', 'fazenda', 'meuinss', 'regularize', 'dividaativa', 'desenrola', 'detran', 'serasa'],
      textKeywords: ['gov.br', 'governo federal', 'receita federal', 'dívida ativa', 'divida ativa', 'programa regularize', 'pgfn', 'meu inss', 'detran'],
      domains: ['gov.br', 'serasa.com.br']
    },
    { name: 'Correios', keywords: ['correios', 'sedex', 'pac-'], textKeywords: ['correios', 'alfândega', 'alfandega'], domains: ['correios.com.br'] },
    { name: 'Mercado Livre / Mercado Pago', keywords: ['mercadolivre', 'mercadopago'], textKeywords: ['mercado livre', 'mercado pago'], domains: ['mercadolivre.com.br', 'mercadopago.com.br'] },
    { name: 'Shopee', keywords: ['shopee'], textKeywords: ['shopee'], domains: ['shopee.com.br'] },
    { name: 'Amazon', keywords: ['amazon'], textKeywords: ['amazon'], domains: ['amazon.com.br', 'amazon.com'] },
    { name: 'Magazine Luiza', keywords: ['magalu', 'magazineluiza'], textKeywords: ['magazine luiza', 'magalu'], domains: ['magazineluiza.com.br', 'magalu.com'] },
    { name: 'PayPal', keywords: ['paypal'], textKeywords: ['paypal'], domains: ['paypal.com'] },
    { name: 'Netflix', keywords: ['netflix'], textKeywords: ['netflix'], domains: ['netflix.com'] },
    { name: 'Apple / iCloud', keywords: ['apple', 'icloud'], textKeywords: ['apple id', 'icloud'], domains: ['apple.com', 'icloud.com'] },
    { name: 'PicPay / PagBank', keywords: ['picpay', 'pagbank', 'pagseguro'], textKeywords: ['picpay', 'pagbank', 'pagseguro'], domains: ['picpay.com', 'pagbank.com.br', 'pagseguro.uol.com.br'] },
    { name: 'Instagram', keywords: ['instagram'], textKeywords: [], domains: ['instagram.com'] },
    { name: 'WhatsApp', keywords: ['whatsapp'], textKeywords: [], domains: ['whatsapp.com', 'wa.me'] },
    { name: 'Google', keywords: ['google'], textKeywords: [], domains: ['google.com', 'google.com.br'] }
  ];

  // Lista de marcas-alvo para motor de Typosquatting (Leetspeak + Distância de Levenshtein)
  const TYPOSQUAT_TARGETS = [
    { brand: 'Nubank', token: 'nubank', official: ['nubank.com.br'] },
    { brand: 'Itaú', token: 'itau', official: ['itau.com.br'] },
    { brand: 'Bradesco', token: 'bradesco', official: ['bradesco.com.br', 'banco.bradesco'] },
    { brand: 'Caixa', token: 'caixa', official: ['caixa.gov.br'] },
    { brand: 'Santander', token: 'santander', official: ['santander.com.br'] },
    { brand: 'Correios', token: 'correios', official: ['correios.com.br'] },
    { brand: 'Mercado Livre', token: 'mercadolivre', official: ['mercadolivre.com.br'] },
    { brand: 'Mercado Pago', token: 'mercadopago', official: ['mercadopago.com.br'] },
    { brand: 'Shopee', token: 'shopee', official: ['shopee.com.br'] },
    { brand: 'Amazon', token: 'amazon', official: ['amazon.com.br', 'amazon.com'] },
    { brand: 'Magalu', token: 'magalu', official: ['magalu.com', 'magazineluiza.com.br'] },
    { brand: 'PayPal', token: 'paypal', official: ['paypal.com'] },
    { brand: 'Netflix', token: 'netflix', official: ['netflix.com'] },
    { brand: 'Apple', token: 'apple', official: ['apple.com'] },
    { brand: 'Microsoft', token: 'microsoft', official: ['microsoft.com'] },
    { brand: 'Google', token: 'google', official: ['google.com', 'google.com.br'] },
    { brand: 'WhatsApp', token: 'whatsapp', official: ['whatsapp.com', 'wa.me'] },
    { brand: 'Instagram', token: 'instagram', official: ['instagram.com'] },
    { brand: 'PicPay', token: 'picpay', official: ['picpay.com'] },
    { brand: 'PagBank', token: 'pagbank', official: ['pagbank.com.br'] },
    { brand: 'Serasa', token: 'serasa', official: ['serasa.com.br'] },
    { brand: 'Receita Federal', token: 'receita', official: ['gov.br'] }
  ];

  function normalizeLeetspeak(str) {
    return str
      .toLowerCase()
      .replace(/rn/g, 'm')
      .replace(/vv/g, 'w')
      .replace(/0/g, 'o')
      .replace(/1/g, 'l')
      .replace(/3/g, 'e')
      .replace(/4/g, 'a')
      .replace(/5/g, 's')
      .replace(/7/g, 't')
      .replace(/8/g, 'b')
      .replace(/@/g, 'a');
  }

  function levenshteinDistance(a, b) {
    if (a === b) return 0;
    const m = a.length;
    const n = b.length;
    if (m === 0) return n;
    if (n === 0) return m;
    const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
    for (let i = 0; i <= m; i++) dp[i][0] = i;
    for (let j = 0; j <= n; j++) dp[0][j] = j;
    for (let i = 1; i <= m; i++) {
      for (let j = 1; j <= n; j++) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
      }
    }
    return dp[m][n];
  }

  function detectTyposquatting(hostname) {
    const cleanHost = hostname.toLowerCase().replace(/^www\./, '');
    const labels = cleanHost.split('.')[0].split(/[-_]/).filter((part) => part.length >= 4);
    const fullMain = cleanHost.split('.')[0];
    if (fullMain.length >= 4 && !labels.includes(fullMain)) labels.push(fullMain);

    for (const target of TYPOSQUAT_TARGETS) {
      const isOfficial = target.official.some((d) => cleanHost === d || cleanHost.endsWith(`.${d}`));
      if (isOfficial) continue;

      for (const rawPart of labels) {
        const leetL = normalizeLeetspeak(rawPart);
        const leetI = rawPart.toLowerCase().replace(/0/g, 'o').replace(/1/g, 'i').replace(/3/g, 'e').replace(/4/g, 'a').replace(/5/g, 's');

        if (leetL === target.token || leetI === target.token) {
          if (rawPart !== target.token) {
            return { brand: target.brand, matchedPart: rawPart, official: target.official[0], reason: 'troca de letras por números (leetspeak)' };
          }
          return { brand: target.brand, matchedPart: rawPart, official: target.official[0], reason: 'uso do nome da marca em domínio falso' };
        }

        if (target.token.length >= 5) {
          const maxDist = target.token.length >= 7 ? 2 : 1;
          const dist = Math.min(levenshteinDistance(leetL, target.token), levenshteinDistance(leetI, target.token));
          if (dist > 0 && dist <= maxDist && Math.abs(rawPart.length - target.token.length) <= 2) {
            return { brand: target.brand, matchedPart: rawPart, official: target.official[0], reason: 'grafia quase idêntica (typosquatting)' };
          }
        }
      }
    }
    return null;
  }

  const SUSPICIOUS_TLDS = [
    '.xyz', '.top', '.click', '.site', '.online', '.shop', '.vip', '.loan',
    '.win', '.icu', '.buzz', '.club', '.work', '.tk', '.ml', '.ga', '.cf',
    '.gq', '.monster', '.rest', '.fit', '.live', '.life', '.promo', '.sbs'
  ];

  const URL_SHORTENERS = [
    'bit.ly', 'tinyurl.com', 'cutt.ly', 'is.gd', 't.co', 'shorturl.at',
    'rb.gy', 'encurtador.com.br', 'abre.ai', 'bityli.com', 'tiny.cc', 'rebrand.ly'
  ];

  const DANGEROUS_EXTENSIONS = [
    { ext: '.apk', label: 'Aplicativo Android fora da loja oficial (.APK)', risk: 55 },
    { ext: '.exe', label: 'Programa executável de Windows (.EXE)', risk: 55 },
    { ext: '.scr', label: 'Protetor de tela executável (.SCR - muito usado em vírus bancários)', risk: 60 },
    { ext: '.bat', label: 'Script de comandos (.BAT)', risk: 55 },
    { ext: '.vbs', label: 'Script Visual Basic (.VBS)', risk: 55 },
    { ext: '.msi', label: 'Instalador de sistema (.MSI)', risk: 50 },
    { ext: '.cmd', label: 'Script de sistema (.CMD)', risk: 50 },
    { ext: '.zip', label: 'Arquivo compactado (.ZIP) — frequentemente esconde trojans', risk: 30 },
    { ext: '.rar', label: 'Arquivo compactado (.RAR) — pode ocultar malware', risk: 30 }
  ];

  // --- Padrões de Engenharia Social e Golpes em Conversas / Perfis / PIX ---
  const SCAM_PATTERNS = [
    {
      id: 'fake_relative',
      category: 'Golpe do Novo Número / Falso Parente',
      weight: 45,
      regex: /(troquei de n[uú]mero|n[uú]mero novo|celular (quebrou|caiu|foi para a assist[eê]ncia|molhou)|oi (m[aã]e|pai|tia|v[oó])[\s,!.]*agenda esse|pagar um boleto urgente|meu app do banco bloqueou)/i,
      title: 'Padrão clássico do "Golpe do Novo Número"',
      detail: 'Golpistas fingem ser filhos ou parentes com celular quebrado para pedir transferências PIX ou pagamento de boletos urgentes.'
    },
    {
      id: 'fake_bank_center',
      category: 'Falsa Central de Segurança Bancária',
      weight: 48,
      regex: /(compra (suspeita|aprovada|em an[aá]lise) no valor|reconhece (essa|esta) (compra|transa[cç][aã]o)|central de seguran[cç]a|m[oó]dulo de seguran[cç]a|fazer um pix de (estorno|devolu[cç][aã]o|valida[cç][aã]o|teste)|cancelar a compra digite|ligue urgente para 0800)/i,
      title: 'Tentativa de Falsa Central de Banco / Suporte',
      detail: 'Criminosos criam pânico sobre uma falsa compra no cartão para induzir você a clicar em links, instalar apps espiões ou transferir dinheiro.'
    },
    {
      id: 'remote_access',
      category: 'Roubo de Controle do Aparelho (RAT)',
      weight: 55,
      regex: /(anydesk|teamviewer|rustdesk|quicksupport|acesso remoto|varredura de seguran[cç]a no aparelho|compartilhar a tela)/i,
      title: 'Pedido de Acesso Remoto ou Varredura Falsa',
      detail: 'Nenhum banco pede para instalar programas de suporte remoto ou compartilhar tela. Isso dá controle total do seu celular ao golpista.'
    },
    {
      id: 'customs_correios',
      category: 'Golpe da Falsa Taxa de Alfândega / Correios',
      weight: 45,
      regex: /(objeto (retido|aguardando pagamento|barrado)|taxa (alfandeg[aá]ria|de libera[cç][aã]o|de despacho)|regularize (sua encomenda|seu envio)|alf[aâ]ndega|tributa[cç][aã]o postal)/i,
      title: 'Falsa Cobrança de Encomenda Retida',
      detail: 'Mensagens de SMS ou WhatsApp cobrando taxas de entrega com link próprio quase sempre levam a páginas falsas que roubam PIX e dados do cartão.'
    },
    {
      id: 'two_factor_theft',
      category: 'Clonagem de WhatsApp / Roubo de Conta',
      weight: 52,
      regex: /(c[oó]digo de (6 d[ií]gitos|verifica[cç][aã]o|confirma[cç][aã]o|seguran[cç]a)|me passa o c[oó]digo que chegou por sms|confirmar seu an[uú]ncio na olx|confirmar reserva com o c[oó]digo)/i,
      title: 'Tentativa de Roubo de Código de 6 Dígitos (2FA)',
      detail: 'Quem pede um código recebido por SMS está tentando clonar seu WhatsApp, Instagram ou redefinir sua senha bancária.'
    },
    {
      id: 'task_scam_pix_multiplier',
      category: 'Golpe da Tarefa Remunerada / Robô do PIX',
      weight: 46,
      regex: /(curtir v[ií]deos e ganhar|ganhe de r\$\s*\d+ a r\$\s*\d+ por dia|tarefas? (remuneradas?|pr[eé]-pagas?)|avaliar produtos na (shopee|amazon|shein)|urubu do pix|rob[oô] do pix|multiplicar seu pix|retorno garantido em minutos|desbloquear n[ií]vel vip)/i,
      title: 'Promessa Irreal de Dinheiro Fácil ou Multiplicação de PIX',
      detail: 'Esquemas de "curtir vídeos" ou "multiplicar PIX" pagam centavos no início e depois exigem depósitos altos que nunca são devolvidos.'
    },
    {
      id: 'fake_store_social',
      category: 'Loja Suspeita / Fraude de E-commerce',
      weight: 38,
      regex: /(iphone (de vitrine|lacrado) por r\$\s*[12]\.?\d{2}|pagamento somente via pix|desconto especial s[oó] no pix agora|queima de estoque urgente|receita federal leil[aã]o de lotes)/i,
      title: 'Oferta Comercial com Forte Indício de Loja Fantasma',
      detail: 'Aparelhos caros por preços muito abaixo do mercado e exigência de pagamento antecipado apenas por PIX são marcas registradas de perfis falsos.'
    },
    {
      id: 'fake_gov_divida_ativa',
      category: 'Falsa Cobrança Gov.br / Receita Federal / Dívida Ativa',
      weight: 58,
      regex: /(d[ií]vida ativa( da uni[aã]o)?|a[cç][aã]o de cobran[cç]a.{0,40}cpf|pend[eê]ncias em seu nome|programa regularize|bloqueio de valores em suas contas|bloqueio.{0,25}contas? banc[aá]rias?|prezado\(?a?\)?\s*contribuinte|regulariza[cç][aã]o.{0,30}(cpf|cnpj|mei)|cancelamento do (seu )?(cpf|cnpj|mei)|sisbajud|penhora online)/i,
      title: 'Golpe da Falsa Dívida Ativa / Receita Federal / Gov.br',
      detail: 'A Receita Federal, a PGFN e o Governo Federal NUNCA enviam cobranças de Dívida Ativa ou links de regularização pelo WhatsApp ou SMS ameaçando bloqueio de contas bancárias.'
    },
    {
      id: 'fake_whatsapp_business_recent',
      category: 'Conta Comercial Falsa no WhatsApp',
      weight: 40,
      regex: /(conta comercial[\s\S]{0,60}cadastrada\s+h[aá]\s+(um\s+m[eê]s|1\s+m[eê]s|\d+\s+dias?|uma\s+semana|duas\s+semanas|pouco\s+tempo)|conta comercial[\s\S]{0,120}(gov\.br|governo federal|receita federal|d[ií]vida ativa|correios|banco central))/i,
      title: 'Conta comercial recém-criada no WhatsApp simulando órgão oficial',
      detail: 'No print consta "Conta comercial cadastrada há pouco tempo" — golpistas usam números descartáveis com logotipo do governo ou bancos para enganar vítimas.'
    },
    {
      id: 'fake_detran_cnh_cartorio',
      category: 'Falsa Suspensão de CNH / Cartório / Multa',
      weight: 48,
      regex: /((suspens[aã]o|cassa[cç][aã]o|bloqueio) da (sua )?cnh|processo administrativo.{0,25}cnh|protesto em cart[oó]rio|t[ií]tulo protestado|guia das.{0,25}(atraso|vencida|regularize))/i,
      title: 'Golpe de falsa suspensão de CNH, MEI ou protesto em cartório',
      detail: 'Mensagens com alertas alarmantes sobre CNH, MEI ou protesto em cartório levando a links externos são golpes recorrentes para cobrar taxas falsas via PIX.'
    },
    {
      id: 'urgency_pressure',
      category: 'Gatilho Psicológico de Urgência / Ameaça',
      weight: 26,
      regex: /(aten[cç][aã]o necess[aá]ria|bloqueio imediato do seu cpf|falta de regulariza[cç][aã]o pode levar ao bloqueio|evite o bloqueio|[uú]ltimo aviso antes do bloqueio|sua conta ser[aá] encerrada hoje|pague nos pr[oó]ximos \d+ minutos|intima[cç][aã]o judicial urgente|mandado de bloqueio|descontos? de at[eé] \d+\s*(%|por cento))/i,
      title: 'Pressão Psicológica, Ameaça de Bloqueio ou Desconto Isca',
      detail: 'O texto combina medo de bloqueio financeiro com urgência ou descontos altos para fazer você clicar no link sem checar os canais oficiais.'
    },
    {
      id: 'prize_gov_benefit',
      category: 'Falso Prêmio / Loteria / Benefício',
      weight: 44,
      regex: /(valores esquecidos liberados no seu cpf|resgate imediato via pix|voc[eê] foi sorteado|parab[eé]ns[,!\s]+voc[eê] ganhou|pague apenas a taxa de envio do brinde|indeniza[cç][aã]o liberada pelo governo|congratulations[,!\s]+you(\s+have)?\s+won|won a (prize|lottery|gift|iphone)|claim your (prize|reward|bonus))/i,
      title: 'Isca de Falso Prêmio, Sorteio ou Benefício',
      detail: 'Promessas inesperadas de prêmios, sorteios ou valores esquecidos são uma das iscas mais usadas para roubar dados e taxas via PIX ou cartão.'
    },
    {
      id: 'irreversible_payment',
      category: 'Exigência de Pagamento Irreversível / Cripto / Gift Card',
      weight: 44,
      regex: /(pague (com|via|em) (bitcoin|btc|usdt|criptomoeda|gift\s*card|vale[\s-]*presente|cart[aã]o presente)|taxa de (ativa[cç][aã]o|desbloqueio|libera[cç][aã]o|cadastro) de r\$\s*\d+|pay.{0,20}(gift card|bitcoin|crypto|wire transfer)|delivery fee of \$)/i,
      title: 'Cobrança de pagamento irreversível ou micro-taxa de desbloqueio',
      detail: 'Golpistas exigem PIX antecipado, criptomoedas, gift cards ou pequenas taxas de "liberação" para roubar seu dinheiro ou clonar seu cartão.'
    },
    {
      id: 'urgency_en_pressure',
      category: 'Pressão Psicológica / Conta em Risco',
      weight: 34,
      regex: /(your account (will be|has been) (closed|suspended|locked)|immediate action required|verify your account (now|immediately)|click (the link|here) to (verify|claim|unlock))/i,
      title: 'Pressão de urgência e pedido de clique imediato',
      detail: 'Mensagens ameaçando suspensão imediata da conta ou exigindo clique rápido servem para induzir vítimas a digitar senhas em páginas falsas.'
    }
  ];

  // --- Exemplos Reais para Teste em 1 Clique ---
  const EXAMPLES = {
    correios: {
      category: 'chat',
      channel: 'SMS / Ligação',
      text: 'CORREIOS INFORMA: Seu pacote BR8941209BR foi retido na alfândega por falta de pagamento da taxa de liberação (R$ 47,90). Regularize hoje para evitar devolução em: http://correios-taxas-br.xyz/pagar-guia'
    },
    whatsapp_filho: {
      category: 'chat',
      channel: 'WhatsApp',
      text: 'Oi mãe, tudo bem? Meu celular caiu e quebrou a tela, estou usando esse número novo provisório. Agenda aí! Mãe, meu app do banco bloqueou por causa da troca de aparelho e preciso pagar um fornecedor urgente de R$ 1.250,00 agora via PIX, você consegue fazer pra mim e te devolvo às 18h?'
    },
    loja_instagram: {
      category: 'profile',
      channel: 'Instagram / TikTok',
      checks: { chkLowPrice: true, chkOnlyPix: true, chkClosedComments: true, chkRecentAccount: true, chkNoCnpj: true, chkPressuring: true },
      text: 'Perfil @importados_outlet_vip_br no Instagram. Bio: "Lote Receita Federal! iPhone 15 Pro Max 256GB Lacrado por apenas R$ 1.890 à vista no PIX! Envio imediato para todo Brasil. Últimas 2 unidades do estoque promocional, chame no link da bio!"'
    },
    banco_apk: {
      category: 'link',
      channel: 'SMS / Ligação',
      text: 'ALERTA NUBANK: Compra suspeita aprovada no valor de R$ 3.490,00. Caso não reconheça, baixe imediatamente o Módulo de Segurança e Varredura para cancelar: http://nubank-seguranca-app.top/ModuloSegurancaNubank.apk'
    },
    renda_extra: {
      category: 'pix',
      channel: 'WhatsApp',
      text: 'Parabéns! Seu número foi selecionado para trabalhar em casa curtindo vídeos do TikTok e avaliando produtos da Shopee. Ganhe de R$ 300 a R$ 850 por dia direto no seu PIX! Para liberar a tarefa VIP nº 3 e receber R$ 1.200 de comissão, deposite a taxa de ativação de R$ 150 na chave PIX aleatória.'
    },
    seguro: {
      category: 'link',
      channel: 'Site / Loja',
      text: 'https://www.gov.br/pt-br/servicos'
    }
  };

  // --- Referências de Elementos do DOM ---
  const els = {
    catTabs: document.querySelectorAll('.cat-tab'),
    profileExtraFields: document.getElementById('profileExtraFields'),
    scamInput: document.getElementById('scamInput'),
    charCounter: document.getElementById('charCounter'),
    inputLabel: document.getElementById('inputLabel'),
    btnUploadPrint: document.getElementById('btnUploadPrint'),
    printFileInput: document.getElementById('printFileInput'),
    printPreviewBox: document.getElementById('printPreviewBox'),
    printPreviewImg: document.getElementById('printPreviewImg'),
    printFileName: document.getElementById('printFileName'),
    printStatusText: document.getElementById('printStatusText'),
    btnRemovePrint: document.getElementById('btnRemovePrint'),
    btnPaste: document.getElementById('btnPaste'),
    btnClear: document.getElementById('btnClear'),
    btnAnalyze: document.getElementById('btnAnalyze'),
    btnNewCheck: document.getElementById('btnNewCheck'),
    examplePills: document.querySelectorAll('.example-pill'),

    secResults: document.getElementById('secResults'),
    loadingState: document.getElementById('loadingState'),
    loadingStepText: document.getElementById('loadingStepText'),
    resultContent: document.getElementById('resultContent'),

    riskBanner: document.getElementById('riskBanner'),
    riskMeter: document.getElementById('riskMeter'),
    riskPercentPill: document.getElementById('riskPercentPill'),
    riskLevelBadge: document.getElementById('riskLevelBadge'),
    threatCategoryWrap: document.getElementById('threatCategoryWrap'),
    threatCategoryBadge: document.getElementById('threatCategoryBadge'),
    resultHeadline: document.getElementById('resultHeadline'),
    resultSubheadline: document.getElementById('resultSubheadline'),

    btnShareWhatsapp: document.getElementById('btnShareWhatsapp'),
    btnCopyReport: document.getElementById('btnCopyReport'),
    copyReportText: document.getElementById('copyReportText'),

    aiVerdictBox: document.getElementById('aiVerdictBox'),
    aiVerdictText: document.getElementById('aiVerdictText'),
    aiEngineBadge: document.getElementById('aiEngineBadge'),
    aiStatusLabel: document.getElementById('aiStatusLabel'),

    linkChecksAccordion: document.getElementById('linkChecksAccordion'),
    linkChecksCount: document.getElementById('linkChecksCount'),
    linkChecksList: document.getElementById('linkChecksList'),

    extractedEntitiesBox: document.getElementById('extractedEntitiesBox'),
    entitiesList: document.getElementById('entitiesList'),
    signalsSection: document.getElementById('signalsSection'),
    signalsList: document.getElementById('signalsList'),
    preventionSection: document.getElementById('preventionSection'),
    preventionTipsList: document.getElementById('preventionTipsList'),

    secHistory: document.getElementById('secHistory'),
    historyList: document.getElementById('historyList'),
    btnClearHistory: document.getElementById('btnClearHistory'),

    btnToggleTheme: document.getElementById('btnToggleTheme'),
    iconSun: document.getElementById('iconSun'),
    iconMoon: document.getElementById('iconMoon'),

    btnMobAiSettings: document.getElementById('btnMobAiSettings'),
    btnCloseAiModal: document.getElementById('btnCloseAiModal'),
    aiModal: document.getElementById('aiModal'),
    aiModeSelect: document.getElementById('aiModeSelect'),
    cfEndpointInput: document.getElementById('cfEndpointInput'),
    geminiApiKeyInput: document.getElementById('geminiApiKeyInput'),
    btnSaveAiConfig: document.getElementById('btnSaveAiConfig'),

    // Checkboxes de Perfil
    chkLowPrice: document.getElementById('chkLowPrice'),
    chkOnlyPix: document.getElementById('chkOnlyPix'),
    chkClosedComments: document.getElementById('chkClosedComments'),
    chkRecentAccount: document.getElementById('chkRecentAccount'),
    chkNoCnpj: document.getElementById('chkNoCnpj'),
    chkPressuring: document.getElementById('chkPressuring')
  };

  // --- Inicialização ---
  function init() {
    initTheme();
    initAiConfigUI();
    renderHistory();
    bindEvents();
    if (window.location.hash === '#config-ia') {
      els.aiModal.classList.remove('hidden');
      history.replaceState(null, '', window.location.pathname);
    }
  }

  function initTheme() {
    const savedTheme = localStorage.getItem('ed_theme_v2') || 'light';
    document.documentElement.setAttribute('data-theme', savedTheme);
    updateThemeIcons(savedTheme);
  }

  function updateThemeIcons(theme) {
    if (theme === 'dark') {
      els.iconSun.classList.remove('hidden');
      els.iconMoon.classList.add('hidden');
    } else {
      els.iconSun.classList.add('hidden');
      els.iconMoon.classList.remove('hidden');
    }
  }

  function initAiConfigUI() {
    els.aiModeSelect.value = state.aiConfig.mode;
    els.cfEndpointInput.value = state.aiConfig.cfEndpoint;
    els.geminiApiKeyInput.value = state.aiConfig.geminiKey;
    updateAiStatusBadge();
  }

  function updateAiStatusBadge() {
    if (!els.aiStatusLabel) return;
    const mode = state.aiConfig.mode;
    if (mode === 'gemini' && state.aiConfig.geminiKey) {
      els.aiStatusLabel.textContent = 'IA Gemini';
    } else if (mode === 'cloudflare') {
      els.aiStatusLabel.textContent = 'IA Cloud';
    } else if (mode === 'local') {
      els.aiStatusLabel.textContent = 'IA Local';
    } else {
      els.aiStatusLabel.textContent = 'IA';
    }
  }

  // --- Eventos de Interface ---
  function bindEvents() {
    // Alternar Tema
    els.btnToggleTheme.addEventListener('click', () => {
      const current = document.documentElement.getAttribute('data-theme') || 'light';
      const next = current === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', next);
      localStorage.setItem('ed_theme_v2', next);
      updateThemeIcons(next);
    });

    // Seletor de Categoria (Auto-Detectar + Slicer 4 opções)
    els.catTabs.forEach((tab) => {
      tab.addEventListener('click', () => {
        els.catTabs.forEach((t) => {
          t.classList.remove('active');
          t.setAttribute('aria-selected', 'false');
        });
        tab.classList.add('active');
        tab.setAttribute('aria-selected', 'true');
        state.category = tab.dataset.category;
        updateCategoryPrompts(state.category);
      });
    });

    // Enviar Print da Galeria / Câmera
    if (els.btnUploadPrint && els.printFileInput) {
      els.btnUploadPrint.addEventListener('click', () => {
        els.printFileInput.click();
      });

      els.printFileInput.addEventListener('change', async (e) => {
        const file = e.target.files && e.target.files[0];
        if (file) {
          await handlePrintFile(file);
        }
        els.printFileInput.value = '';
      });
    }

    // Contador de caracteres ao vivo (estilo Cybersecurity Reach)
    const syncCharCounter = () => {
      if (!els.charCounter) return;
      const len = els.scamInput.value.length;
      if (len > 0) {
        els.charCounter.textContent = `${len} / 4000`;
        els.charCounter.classList.remove('hidden');
      } else {
        els.charCounter.classList.add('hidden');
      }
    };
    els.scamInput.addEventListener('input', syncCharCounter);

    // Permitir colar print direto da área de transferência (Ctrl+V ou colar imagem)
    els.scamInput.addEventListener('paste', async (e) => {
      const items = e.clipboardData && e.clipboardData.items;
      if (!items) return;
      for (const item of items) {
        if (item.type && item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            await handlePrintFile(file);
          }
          break;
        }
      }
    });

    // Remover Print anexado
    if (els.btnRemovePrint) {
      els.btnRemovePrint.addEventListener('click', clearAttachedPrint);
    }

    // Colar da Área de Transferência
    els.btnPaste.addEventListener('click', async () => {
      try {
        const text = await navigator.clipboard.readText();
        if (text) {
          els.scamInput.value = text;
          els.scamInput.focus();
        }
      } catch (err) {
        els.scamInput.focus();
        alert('Toque e segure no campo de texto para colar o conteúdo copiado.');
      }
    });

    // Limpar
    els.btnClear.addEventListener('click', () => {
      els.scamInput.value = '';
      clearAttachedPrint();
      resetProfileCheckboxes();
      els.scamInput.focus();
    });

    // Nova verificação (volta ao topo e limpa)
    if (els.btnNewCheck) {
      els.btnNewCheck.addEventListener('click', () => {
        els.scamInput.value = '';
        clearAttachedPrint();
        resetProfileCheckboxes();
        els.secResults.classList.add('hidden');
        window.scrollTo({ top: 0, behavior: 'smooth' });
        els.scamInput.focus();
      });
    }

    // Exemplos Rápidos
    els.examplePills.forEach((pill) => {
      pill.addEventListener('click', () => {
        const key = pill.dataset.example;
        const ex = EXAMPLES[key];
        if (!ex) return;

        els.catTabs.forEach((t) => {
          const isMatch = t.dataset.category === ex.category;
          t.classList.toggle('active', isMatch);
          t.setAttribute('aria-selected', isMatch ? 'true' : 'false');
        });
        state.category = ex.category;
        state.channel = ex.channel || 'Qualquer canal';
        updateCategoryPrompts(ex.category);

        resetProfileCheckboxes();
        if (ex.checks) {
          Object.keys(ex.checks).forEach((chkId) => {
            if (els[chkId]) els[chkId].checked = ex.checks[chkId];
          });
        }

        els.scamInput.value = ex.text;
        const details = pill.closest('details');
        if (details) details.open = false;
        runFullAnalysis();
      });
    });

    // Botão Principal de Análise
    els.btnAnalyze.addEventListener('click', () => {
      runFullAnalysis();
    });

    // Compartilhar Alerta no WhatsApp
    els.btnShareWhatsapp.addEventListener('click', () => {
      if (!state.lastResult) return;
      const r = state.lastResult;
      const text = [
        `🛡️ *ALERTA ESCUDO DIGITAL*`,
        `Avaliação: *${r.levelLabel}*${r.level !== 'unknown' ? ` (${r.score}% risco)` : ''}`,
        ...(r.threatCategory ? [`Categoria: ${r.threatCategory}`] : []),
        `Diagnóstico: ${r.headline}`,
        ``,
        `Principais sinais:`,
        ...r.signals.slice(0, 3).map((s) => `• ${s.title}`),
        ``,
        `Recomendação: ${r.tips[0] ? r.tips[0].title + ' - ' + r.tips[0].desc : 'Não clique nem faça PIX sem confirmar em canal oficial.'}`
      ].join('\n');

      const url = `https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`;
      window.open(url, '_blank', 'noopener,noreferrer');
    });

    // Copiar Diagnóstico
    els.btnCopyReport.addEventListener('click', async () => {
      if (!state.lastResult) return;
      const r = state.lastResult;
      const report = [
        `=== DIAGNÓSTICO ESCUDO DIGITAL ===`,
        `Risco Calculado: ${r.score}% (${r.levelLabel})`,
        `Classificação: ${r.threatCategory}`,
        `Resumo: ${r.headline}`,
        `Parecer da IA: ${r.aiVerdict}`,
        ``,
        `Sinais Identificados:`,
        ...r.signals.map((s) => `- ${s.title}: ${s.detail}`),
        ``,
        `Dicas de Prevenção:`,
        ...r.tips.map((t, i) => `${i + 1}. ${t.title}: ${t.desc}`)
      ].join('\n');

      try {
        await navigator.clipboard.writeText(report);
        els.copyReportText.textContent = 'Copiado!';
        setTimeout(() => {
          els.copyReportText.textContent = 'Copiar';
        }, 2200);
      } catch (_) {
        alert('Não foi possível copiar automaticamente.');
      }
    });

    // Histórico
    els.btnClearHistory.addEventListener('click', () => {
      state.history = [];
      localStorage.removeItem('ed_history');
      renderHistory();
    });

    // Modal de IA
    const openModal = () => els.aiModal.classList.remove('hidden');
    const closeModal = () => els.aiModal.classList.add('hidden');
    if (els.btnMobAiSettings) els.btnMobAiSettings.addEventListener('click', openModal);
    els.btnCloseAiModal.addEventListener('click', closeModal);
    els.aiModal.addEventListener('click', (e) => {
      if (e.target === els.aiModal) closeModal();
    });

    els.btnSaveAiConfig.addEventListener('click', () => {
      state.aiConfig.mode = els.aiModeSelect.value;
      state.aiConfig.cfEndpoint = els.cfEndpointInput.value.trim() || '/api/analyze';
      state.aiConfig.geminiKey = els.geminiApiKeyInput.value.trim();

      localStorage.setItem('ed_ai_mode', state.aiConfig.mode);
      localStorage.setItem('ed_cf_endpoint', state.aiConfig.cfEndpoint);
      localStorage.setItem('ed_gemini_key', state.aiConfig.geminiKey);

      updateAiStatusBadge();
      closeModal();
    });
  }

  function updateCategoryPrompts(category) {
    if (category === 'profile') {
      els.profileExtraFields.classList.remove('hidden');
    } else {
      els.profileExtraFields.classList.add('hidden');
    }

    const labels = {
      auto: 'Cole aqui o link, mensagem, arroba (@) ou descrição da situação:',
      link: 'Cole o link (URL), endereço do site ou nome do arquivo suspeito:',
      chat: 'Cole o texto da conversa de WhatsApp, SMS, e-mail ou mensagem direta:',
      profile: 'Informe o @usuario da loja/perfil, texto da bio, oferta ou link divulgado:',
      pix: 'Descreva a cobrança PIX, código Copia e Cola, boleto ou proposta de renda extra:'
    };
    const placeholders = {
      auto: 'Ex: "Olá mãe, troquei de número e preciso pagar um boleto urgente..." ou http://site-suspeito.xyz/fatura.apk',
      link: 'Ex: https://rastreamento-correios-taxa.xyz/pagar ou Comprovante_Pix_2026.apk',
      chat: 'Ex: "CAIXA INFORMA: Seu CPF será bloqueado hoje. Acesse o link abaixo para atualizar seus dados..."',
      profile: 'Ex: "@loja_iphones_baratos_br - Vendendo iPhone 15 Pro novo por R$ 1.600 só no PIX antecipado..."',
      pix: 'Ex: "Pediram para eu fazer um PIX de R$ 99 para liberar um empréstimo / desbloquear comissão de tarefas..."'
    };

    els.inputLabel.textContent = labels[category] || labels.auto;
    els.scamInput.placeholder = placeholders[category] || placeholders.auto;
  }

  function resetProfileCheckboxes() {
    ['chkLowPrice', 'chkOnlyPix', 'chkClosedComments', 'chkRecentAccount', 'chkNoCnpj', 'chkPressuring'].forEach((id) => {
      if (els[id]) els[id].checked = false;
    });
  }

  function getSelectedProfileFlags() {
    return {
      lowPrice: els.chkLowPrice && els.chkLowPrice.checked,
      onlyPix: els.chkOnlyPix && els.chkOnlyPix.checked,
      closedComments: els.chkClosedComments && els.chkClosedComments.checked,
      recentAccount: els.chkRecentAccount && els.chkRecentAccount.checked,
      noCnpj: els.chkNoCnpj && els.chkNoCnpj.checked,
      pressuring: els.chkPressuring && els.chkPressuring.checked
    };
  }

  // ==========================================================================
  // MOTOR HEURÍSTICO DE CIBERSEGURANÇA (CAMADA 1 - INSTANTÂNEA)
  // ==========================================================================
  function analyzeHeuristics(rawText, category, channel, profileFlags) {
    // Une URLs quebradas em duas linhas por OCR (ex: https://site.com/caminho\n-extra/consulta.html)
    const normalizedText = rawText
      .trim()
      .replace(/(https?:\/\/[^\s]+)\r?\n\s*([\/\-?&=a-z0-9._~%]+)/gi, '$1$2');
    const text = normalizedText;
    const lower = text.toLowerCase();
    let score = 0;
    const signals = [];
    const entities = [];
    const detectedCategories = new Set();

    // 1. Extração de URLs e Domínios
    const urlRegex = /(?:https?:\/\/[^\s"'<>]+)|(?:\b(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:com|br|org|net|gov|edu|io|co|xyz|top|click|site|online|shop|vip|loan|win|icu|buzz|club|work|info|app|dev|me|ly|at|gy|ai|tk|ml|ga|cf)(?:\/[^\s"'<>]*)?)/gi;
    const rawUrls = text.match(urlRegex) || [];
    const extractedHosts = [];
    const evidenceChecks = [];

    rawUrls.forEach((rawUrl) => {
      const cleanUrl = rawUrl.replace(/[.,;!?)]+$/, '');
      let parsedUrl = null;
      try {
        parsedUrl = new URL(cleanUrl.startsWith('http') ? cleanUrl : `http://${cleanUrl}`);
      } catch (_) {
        return;
      }

      const hostname = parsedUrl.hostname.toLowerCase().replace(/^www\./, '');
      const pathname = parsedUrl.pathname.toLowerCase();
      const hostAndPath = `${hostname}${pathname}`;
      extractedHosts.push({ hostname, pathname, cleanUrl });
      entities.push({ type: 'Link / Domínio', value: cleanUrl });

      // Indicadores individuais para o painel "Verificações do link" (apenas para o primeiro link principal)
      const isPrimaryUrl = extractedHosts.length === 1;
      const urlIssues = [];

      // 1a. Verifica HTTPS / SSL
      const isPlainHttp = cleanUrl.toLowerCase().startsWith('http://');
      const hasExplicitHttps = cleanUrl.toLowerCase().startsWith('https://');
      if (isPlainHttp) {
        score += 18;
        signals.push({
          severity: 'warning',
          title: `Conexão sem criptografia segura (HTTP) em "${hostname}"`,
          detail: 'Sites legítimos de bancos, lojas e órgãos públicos utilizam HTTPS com certificado digital válido.'
        });
      }
      if (isPrimaryUrl) {
        evidenceChecks.push({
          id: 'ssl',
          label: 'Certificado HTTPS',
          status: isPlainHttp ? 'warn' : hasExplicitHttps ? 'pass' : 'info',
          detail: isPlainHttp
            ? `O link usa HTTP sem criptografia (${hostname}).`
            : hasExplicitHttps
            ? 'O endereço usa conexão criptografada HTTPS.'
            : 'Protocolo não informado no texto; confira o cadeado HTTPS no navegador.',
          edu: 'HTTPS protege os dados em trânsito, mas golpistas também criam sites falsos com cadeado — verifique sempre o domínio.'
        });
      }

      // 1b. Verifica endereço IP direto, Punycode (homógrafos), @ na URL e excesso de subdomínios
      const isDirectIp = /^(\d{1,3}\.){3}\d{1,3}$/.test(hostname);
      if (isDirectIp) {
        score += 45;
        urlIssues.push('endereço IP direto');
        detectedCategories.add('Phishing / Servidor Oculto');
        signals.push({
          severity: 'danger',
          title: `Link aponta para um endereço IP numérico (${hostname})`,
          detail: 'Empresas reais usam nomes de domínio oficiais. Links com números de IP direto são típicos de servidores de phishing e malware.'
        });
      }

      if (hostname.includes('xn--')) {
        score += 40;
        urlIssues.push('caracteres ocultos (Punycode)');
        detectedCategories.add('Domínio Homógrafo / Phishing');
        signals.push({
          severity: 'danger',
          title: `Domínio com caracteres especiais disfarçados (${hostname})`,
          detail: 'Golpistas usam letras parecidas de outros alfabetos (Punycode) para imitar nomes de sites famosos.'
        });
      }

      if (cleanUrl.includes('@')) {
        score += 38;
        urlIssues.push('uso de "@" para mascarar destino');
        signals.push({
          severity: 'danger',
          title: 'Link tenta disfarçar o verdadeiro endereço usando "@"',
          detail: 'Em uma URL, tudo antes do símbolo "@" é ignorado pelo navegador — truque clássico para esconder o site falso.'
        });
      }

      const subParts = hostname.split('.');
      if (subParts.length >= 4 && !hostname.endsWith('.gov.br') && !hostname.endsWith('.com.br')) {
        score += 18;
        urlIssues.push('excesso de subdomínios');
      }

      // 1c. Verifica Encurtadores de Link
      const isShortener = URL_SHORTENERS.some((sh) => hostname === sh || hostname.endsWith(`.${sh}`));
      if (isShortener) {
        score += 25;
        detectedCategories.add('Link Encurtado / Destino Oculto');
        signals.push({
          severity: 'warning',
          title: `Uso de encurtador de link (${hostname})`,
          detail: 'Encurtadores escondem o verdadeiro endereço do site para impedir que você perceba que o domínio é falso antes de clicar.'
        });
      }
      if (isPrimaryUrl) {
        evidenceChecks.push({
          id: 'redirect',
          label: 'Encurtador / Redirecionamento',
          status: isShortener ? 'warn' : 'pass',
          detail: isShortener
            ? `Link mascarado por encurtador (${hostname}), escondendo o destino final.`
            : 'Não utiliza encurtador conhecido de URL.',
          edu: 'Encurtadores ocultam o site verdadeiro até o momento do clique.'
        });
      }

      // 1d. Verifica TLD Suspeito (.xyz, .top, .click, .site, etc.)
      const matchedTld = SUSPICIOUS_TLDS.find((tld) => hostname.endsWith(tld));
      if (matchedTld) {
        score += 38;
        urlIssues.push(`terminação descartável "${matchedTld}"`);
        detectedCategories.add('Domínio Suspeito / Phishing');
        signals.push({
          severity: 'danger',
          title: `Terminação de domínio de alto risco (${matchedTld}) em "${hostname}"`,
          detail: `Domínios terminados em "${matchedTld}" custam centavos e são descartáveis, sendo amplamente usados por golpistas para clonar sites.`
        });
      }

      // 1e. Verifica Falsificação de Marca / Governo + Typosquatting (Leetspeak / Levenshtein)
      let isOfficialDomain = false;
      let brandImpersonated = false;
      let typoFinding = null;

      OFFICIAL_BRANDS.forEach((brand) => {
        const matchesOfficial = brand.domains.some((d) => hostname === d || hostname.endsWith(`.${d}`));
        if (matchesOfficial) {
          isOfficialDomain = true;
        } else {
          const mentionsBrandInUrl = brand.keywords.some((kw) => hostAndPath.includes(kw));
          if (mentionsBrandInUrl && !brandImpersonated) {
            brandImpersonated = true;
            score += 62;
            detectedCategories.add(`Site Falso Imitando ${brand.name}`);
            signals.push({
              severity: 'danger',
              title: `Site Falso detectado: "${hostname}" NÃO é o portal oficial de ${brand.name}`,
              detail: `O link imita "${brand.name}", mas o endereço oficial verdadeiro termina em ${brand.domains.join(' ou ')}.`
            });
          }
        }
      });

      // 1e-bis. Qualquer domínio com "gov" que NÃO termine em ".gov.br"
      if (!isOfficialDomain && !brandImpersonated && /gov/i.test(hostname) && !hostname.endsWith('.gov.br')) {
        brandImpersonated = true;
        score += 65;
        detectedCategories.add('Site Falso Imitando Governo (.gov.br)');
        signals.push({
          severity: 'danger',
          title: `Domínio falso de Governo: "${hostname}" não termina em ".gov.br"`,
          detail: 'Todo portal oficial do Governo Federal no Brasil usa exclusivamente a terminação ".gov.br". Links ".com" imitando o governo são golpes.'
        });
      }

      // 1e-ter. Motor de Typosquatting (ex: paypa1-secure.xyz, amaz0n.top, nub4nk.com)
      if (!isOfficialDomain) {
        typoFinding = detectTyposquatting(hostname);
        if (typoFinding && !brandImpersonated) {
          brandImpersonated = true;
          score += 64;
          detectedCategories.add(`Imitação de Marca (${typoFinding.brand})`);
          signals.push({
            severity: 'danger',
            title: `Imitação de marca detectada: "${typoFinding.matchedPart}" tenta se passar por ${typoFinding.brand}`,
            detail: `Identificamos ${typoFinding.reason}. O domínio oficial verdadeiro é ${typoFinding.official}.`
          });
        }
      }

      if (isPrimaryUrl) {
        evidenceChecks.push({
          id: 'typosquat',
          label: 'Imitação de marca (Typosquatting)',
          status: brandImpersonated ? 'fail' : 'pass',
          detail: typoFinding
            ? `"${typoFinding.matchedPart}" imita ${typoFinding.brand} (${typoFinding.reason}). Oficial: ${typoFinding.official}.`
            : brandImpersonated
            ? `O domínio "${hostname}" imita uma marca ou órgão oficial.`
            : 'Nenhuma imitação óbvia de marca conhecida no endereço.',
          edu: 'Golpistas trocam letras por números (ex: paypa1, g0v-br, amaz0n) para criar sites quase idênticos.'
        });
      }

      // 1f. Excesso de hífens no domínio (ex: atendimento-seguro-cliente-br.com)
      const hyphenCount = (hostname.match(/-/g) || []).length;
      if (hyphenCount >= 2 && !isOfficialDomain) {
        score += 22;
        urlIssues.push('múltiplos hífens artificiais');
        signals.push({
          severity: 'warning',
          title: `Domínio com múltiplos hífens artificiais ("${hostname}")`,
          detail: 'Golpistas combinam palavras separadas por hífens (como "-atendimento-", "-seguro-", "-taxa-") para simular páginas reais.'
        });
      }

      if (isPrimaryUrl) {
        evidenceChecks.push({
          id: 'url-parse',
          label: 'Estrutura do endereço',
          status: urlIssues.length > 0 ? (matchedTld || isDirectIp ? 'fail' : 'warn') : 'pass',
          detail: urlIssues.length > 0
            ? `Problemas encontrados em "${hostname}": ${urlIssues.join(', ')}.`
            : `Estrutura padrão de domínio em "${hostname}".`,
          edu: 'Verificamos terminações descartáveis (.xyz, .top), IPs diretos, hífens em excesso e truques de ocultação.'
        });
      }

      // 1g. Se for domínio oficial confirmado e sem parâmetros maliciosos
      if (isOfficialDomain && pathname.indexOf('.apk') === -1 && pathname.indexOf('.exe') === -1) {
        signals.push({
          severity: 'safe',
          title: `Domínio oficial verificado: "${hostname}"`,
          detail: 'O endereço principal pertence a uma instituição oficial conhecida. Ainda assim, nunca informe códigos de segurança a terceiros.'
        });
      }
    });

    // 1h. Regra cruzada: Texto cita instituição/governo famoso, mas contém link para domínio NÃO oficial!
    if (extractedHosts.length > 0) {
      OFFICIAL_BRANDS.forEach((brand) => {
        if (!brand.textKeywords || brand.textKeywords.length === 0) return;
        const textMentionsBrand = brand.textKeywords.some((tk) => lower.includes(tk));
        if (!textMentionsBrand) return;

        const unofficialLinks = extractedHosts.filter(
          (h) => !brand.domains.some((d) => h.hostname === d || h.hostname.endsWith(`.${d}`))
        );
        if (unofficialLinks.length > 0) {
          const alreadyFlagged = signals.some(
            (s) => s.severity === 'danger' && s.title.includes(unofficialLinks[0].hostname)
          );
          if (!alreadyFlagged) {
            score += 58;
            detectedCategories.add(`Golpe Imitando ${brand.name}`);
            signals.push({
              severity: 'danger',
              title: `Mensagem cita "${brand.name}", mas envia link externo falso ("${unofficialLinks[0].hostname}")`,
              detail: `O endereço oficial de ${brand.name} é ${brand.domains.join(' ou ')}. Nunca informe CPF ou dados em domínios diferentes.`
            });
          }
        }
      });
    }

    // 2. Verifica Arquivos Maliciosos / Vírus (.apk, .exe, .scr, .bat, etc.)
    let foundMalwareExt = null;
    DANGEROUS_EXTENSIONS.forEach((item) => {
      const extRegex = new RegExp(`\\b[\\w-]+\\${item.ext}\\b|\\${item.ext}([?#/\\s]|$)`, 'i');
      if (extRegex.test(lower)) {
        foundMalwareExt = item;
        score += item.risk;
        detectedCategories.add('Vírus / Aplicativo Malicioso (Malware)');
        entities.push({ type: 'Arquivo Detectado', value: item.ext.toUpperCase() });
        signals.push({
          severity: 'danger',
          title: `Risco Crítico de Vírus: ${item.label}`,
          detail: 'Arquivos com essa extensão podem instalar trojans bancários que leem suas senhas e assumem o controle remoto do seu celular ou computador.'
        });
      }
    });

    if (extractedHosts.length > 0) {
      evidenceChecks.push({
        id: 'malware-file',
        label: 'Download de arquivo / Vírus',
        status: foundMalwareExt ? 'fail' : 'pass',
        detail: foundMalwareExt
          ? `Link aponta para arquivo executável/perigoso (${foundMalwareExt.ext.toUpperCase()}).`
          : 'Nenhum download direto de arquivo executável (.apk, .exe, .zip) detectado na URL.',
        edu: 'Bancos e órgãos públicos jamais pedem para baixar arquivos .APK ou .EXE por link.'
      });
    }

    // 3. Verifica Padrões de Conversa, Engenharia Social e Fraude Financeira
    SCAM_PATTERNS.forEach((pattern) => {
      if (pattern.regex.test(text)) {
        score += pattern.weight;
        detectedCategories.add(pattern.category);
        signals.push({
          severity: pattern.weight >= 40 ? 'danger' : 'warning',
          title: pattern.title,
          detail: pattern.detail
        });
      }
    });

    // 4. Verifica Sinais de Perfil / Loja em Rede Social (Checkboxes + Texto)
    const handleMatch = text.match(/@[a-zA-Z0-9._]{3,30}/g);
    if (handleMatch) {
      handleMatch.forEach((h) => entities.push({ type: 'Perfil Social', value: h }));
    }

    if (profileFlags.lowPrice) {
      score += 32;
      detectedCategories.add('Loja Falsa em Rede Social');
      signals.push({
        severity: 'danger',
        title: 'Preço muito abaixo do valor real de mercado (+50% de desconto)',
        detail: 'Produtos de alta procura (como iPhones, consoles e eletrodomésticos) vendidos pela metade do preço em redes sociais são a principal isca de lojas fantasmas.'
      });
    }
    if (profileFlags.onlyPix) {
      score += 30;
      detectedCategories.add('Risco de Pagamento Sem Garantia');
      signals.push({
        severity: 'danger',
        title: 'Exigência de pagamento exclusivo via PIX antecipado',
        detail: 'Lojas fraudulentas recusam cartão de crédito ou plataformas com proteção ao comprador porque o PIX cai na hora e é sacado rapidamente.'
      });
    }
    if (profileFlags.closedComments) {
      score += 24;
      signals.push({
        severity: 'warning',
        title: 'Comentários desativados ou restritos nas publicações',
        detail: 'Perfis golpistas bloqueiam comentários nas fotos para impedir que vítimas anteriores alertem novos compradores sobre o golpe.'
      });
    }
    if (profileFlags.recentAccount) {
      score += 22;
      signals.push({
        severity: 'warning',
        title: 'Conta recém-criada ou que já mudou de @nome várias vezes',
        detail: 'Golpistas compram perfis antigos ou trocam o nome da loja a cada semana após aplicarem golpes.'
      });
    }
    if (profileFlags.noCnpj) {
      score += 18;
      signals.push({
        severity: 'warning',
        title: 'Ausência de CNPJ verificável e endereço físico real',
        detail: 'Todo comércio eletrônico legalizado no Brasil deve informar CNPJ ativo e canais formais de atendimento.'
      });
    }
    if (profileFlags.pressuring) {
      score += 18;
      signals.push({
        severity: 'warning',
        title: 'Vendedor pressionando para pagamento imediato',
        detail: 'Frases como "só tenho mais um e tem outra pessoa querendo pagar agora" servem para impedir que você pesquise a reputação da loja.'
      });
    }

    // 5. Detecção de Chave PIX / Código PIX Copia e Cola
    if (/000201[0-9a-zA-Z]{20,}/i.test(text)) {
      entities.push({ type: 'Código PIX', value: 'Payload PIX Copia e Cola detectado' });
      score += 15;
      signals.push({
        severity: 'warning',
        title: 'Código "PIX Copia e Cola" identificado na mensagem',
        detail: 'Ao colar um código PIX no banco, confira sempre o NOME COMPLETO e o CNPJ/CPF do destinatário na tela antes de digitar sua senha.'
      });
    }

    // 6. Detecção de entrada Inconclusiva ("unknown" — estilo Cybersecurity Reach)
    // Ex.: telefone isolado sem contexto ou frase curta casual sem links/sinais de golpe
    const isStandalonePhone = /^\+?[\d\s().-]{7,20}$/.test(text);
    const hasProfileCheck = Object.values(profileFlags).some(Boolean);
    const hasConcreteEntities = extractedHosts.length > 0 || Boolean(handleMatch) || /000201[0-9a-zA-Z]{20,}/i.test(text);
    const isInconclusive =
      signals.length === 0 &&
      !hasProfileCheck &&
      (isStandalonePhone || !hasConcreteEntities);

    // Normaliza Score e define um dos 4 níveis claros: high, warn, safe, unknown
    let level = 'safe';
    let levelLabel = 'BAIXO RISCO';
    let headline = 'Sem sinais fortes de golpe';
    let subheadline = 'Não encontramos armadilhas óbvias neste link, mas sempre confira antes de informar senhas ou fazer pagamentos.';

    if (isInconclusive) {
      score = 0;
      level = 'unknown';
      levelLabel = 'INCONCLUSIVO';
      headline = 'Não dá para ter certeza';
      subheadline = isStandalonePhone
        ? 'Apenas um número de telefone solto não permite confirmar se é golpe. Cole a mensagem completa ou explique o que a pessoa pediu.'
        : 'Essa mensagem não tem contexto suficiente para confirmar ou descartar um golpe. Cole a conversa inteira, quem enviou e se há algum link.';
      if (isStandalonePhone) {
        entities.push({ type: 'Telefone informado', value: text });
      }
    } else if (signals.length === 0) {
      score = 8;
      signals.push({
        severity: 'safe',
        title: 'Nenhum padrão explícito de golpe ou arquivo malicioso detectado',
        detail: 'Não encontramos links falsos conhecidos nem gatilhos clássicos de engenharia social neste endereço.'
      });
    } else if (signals.every((s) => s.severity === 'safe')) {
      score = 6;
    } else {
      score = Math.min(99, Math.max(20, score));
    }

    if (level !== 'unknown') {
      if (score >= 60) {
        level = 'high';
        levelLabel = 'ALTO RISCO';
        headline = 'Provável golpe';
        subheadline = 'Esta mensagem ou link apresenta sinais fortes de golpe ou vírus. Não clique, não informe dados e não faça transferências.';
      } else if (score >= 25) {
        level = 'warn';
        levelLabel = 'RISCO MÉDIO';
        headline = 'Tenha cuidado';
        subheadline = 'Encontramos sinais suspeitos que merecem atenção. Confirme por um canal oficial antes de prosseguir.';
      }
    }

    const threatCategory =
      level === 'unknown'
        ? null
        : detectedCategories.size > 0
        ? Array.from(detectedCategories).slice(0, 2).join(' • ')
        : score >= 25
        ? 'Alerta de Segurança'
        : 'Sem ameaça aparente';

    const tips =
      level === 'unknown'
        ? [
            {
              title: 'Cole a mensagem completa ou envie um print',
              desc: 'Inclua quem entrou em contato, o que pediu (PIX, código, dados) e qualquer link enviado para uma análise precisa.'
            },
            {
              title: 'Na dúvida, confirme por outro canal',
              desc: 'Se alguém pediu dinheiro ou dados por um número desconhecido, ligue para o número oficial ou antigo antes de responder.'
            }
          ]
        : buildPersonalizedTips(score, Array.from(detectedCategories), rawUrls.length > 0, channel);

    const localAiVerdict =
      level === 'unknown'
        ? 'Não há informações suficientes nesta entrada para classificar como golpe ou seguro. Golpes dependem do contexto (quem enviou, se há urgência, pedido de pagamento ou link). Envie a conversa completa ou um print.'
        : buildContextualAiNarrative(score, threatCategory || 'Verificação', signals, channel, entities);

    return {
      score,
      level,
      levelLabel,
      threatCategory,
      headline,
      subheadline,
      signals,
      entities,
      extractedHosts,
      evidenceChecks,
      tips,
      aiVerdict: localAiVerdict,
      aiEngineName: 'Escudo Neural (Regras + Heurística)'
    };
  }

  // --- Gerador de Dicas e Sugestões Personalizadas de Prevenção ---
  function buildPersonalizedTips(score, categories, hasUrls, channel) {
    const tips = [];
    const catStr = categories.join(' ').toLowerCase();

    if (catStr.includes('gov') || catStr.includes('receita') || catStr.includes('dívida ativa')) {
      tips.push({
        title: 'A Receita Federal e o Gov.br nunca cobram por WhatsApp',
        desc: 'Para verificar se existe qualquer pendência real no seu CPF, digite você mesmo gov.br ou regularize.pgfn.gov.br no navegador. Jamais clique em links ".com".'
      });
      tips.push({
        title: 'Bloqueie e denuncie o número no WhatsApp',
        desc: 'Toque no botão "Bloquear" na conversa para impedir novas tentativas e alertar o WhatsApp sobre a conta fraudulenta.'
      });
    }

    if (catStr.includes('vírus') || catStr.includes('malware') || catStr.includes('remoto')) {
      tips.push({
        title: 'Jamais instale arquivos .APK ou programas fora da loja oficial',
        desc: 'Bancos e órgãos do governo nunca enviam arquivos de atualização por WhatsApp, SMS ou e-mail. Só instale apps pela Google Play Store ou Apple App Store.'
      });
      tips.push({
        title: 'Se já baixou o arquivo, não abra e ative o Modo Avião',
        desc: 'Apague o arquivo da pasta "Downloads" imediatamente. Se chegou a instalar, desconecte o celular da internet (Modo Avião) e remova o aplicativo.'
      });
    }

    if (catStr.includes('parente') || catStr.includes('novo número') || channel === 'WhatsApp') {
      tips.push({
        title: 'Faça uma chamada de voz ou vídeo para o número antigo',
        desc: 'Golpistas sempre inventam uma desculpa para não atender ligações ("microfone quebrado"). Ligue para o número antigo do familiar para confirmar.'
      });
    }

    if (catStr.includes('banco') || catStr.includes('central')) {
      tips.push({
        title: 'Abra o aplicativo oficial do seu banco diretamente',
        desc: 'Nunca use links ou números 0800 enviados por SMS. Entre no app oficial do seu banco e verifique sua fatura ou extrato lá dentro.'
      });
    }

    if (catStr.includes('alfândega') || catStr.includes('correios')) {
      tips.push({
        title: 'Consulte encomendas apenas no app oficial dos Correios',
        desc: 'Para saber se existe taxa alfandegária real, acesse o portal "Minhas Importações" digitando você mesmo correios.com.br no navegador.'
      });
    }

    if (catStr.includes('loja') || channel === 'Instagram / TikTok') {
      tips.push({
        title: 'Investigue o histórico do perfil e pesquise no Reclame Aqui',
        desc: 'No Instagram, toque nos 3 pontinhos do perfil → "Sobre esta conta" → veja a data de criação e se o perfil trocou de nome várias vezes.'
      });
      tips.push({
        title: 'Prefira plataformas com garantia de entrega (Mercado Pago, Shopee, Cartão)',
        desc: 'Evite transferir PIX direto para contas de pessoas físicas desconhecidas ao comprar pela internet.'
      });
    }

    if (catStr.includes('clonagem') || catStr.includes('6 dígitos')) {
      tips.push({
        title: 'Ative a Confirmação em Duas Etapas (PIN) no WhatsApp e Instagram',
        desc: 'Vá em Configurações → Conta → Confirmação em duas etapas e crie uma senha de 6 dígitos que só você saiba.'
      });
    }

    if (hasUrls) {
      tips.push({
        title: 'Confira o domínio principal antes da primeira barra (/)',
        desc: 'Em um link como "nubank.atendimento-br.xyz/login", o dono real do site é "atendimento-br.xyz" e não o Nubank.'
      });
    }

    // Dicas gerais essenciais sempre presentes
    tips.push({
      title: 'Confira o nome e CPF/CNPJ na tela de confirmação do PIX',
      desc: 'Se uma loja famosa ou órgão público pedir um PIX e o destinatário aparecer em nome de uma Pessoa Física desconhecida, cancele na hora!'
    });

    tips.push({
      title: 'Desconfie sempre de pressa extrema ou lucro fácil',
      desc: 'A pressa é a maior arma do golpista. Qualquer oferta ou cobrança legítima permite que você pare por 10 minutos para checar a fonte.'
    });

    return tips.slice(0, 3);
  }

  // --- Sintetizador Contextual de IA Local (Garante resposta rica mesmo offline / GitHub Pages) ---
  function buildContextualAiNarrative(score, threatCategory, signals, channel, entities) {
    const dangerSignals = signals.filter((s) => s.severity === 'danger');
    const warnSignals = signals.filter((s) => s.severity === 'warning');

    if (score >= 60) {
      const mainReasons = dangerSignals.map((s) => s.title.toLowerCase()).slice(0, 2).join(' e ');
      return `Análise de alta criticidade (${score}% de risco): O conteúdo recebido via ${channel} apresenta assinatura característica de "${threatCategory}". Os indicadores mais graves são: ${mainReasons || 'manipulação psicológica combinada com solicitação financeira'}. A recomendação técnica é interromper qualquer contato imediatamente, bloquear o remetente e não fornecer dados pessoais, códigos ou transferências.`;
    }

    if (score >= 25) {
      const reasons = [...dangerSignals, ...warnSignals].map((s) => s.title.toLowerCase()).slice(0, 2).join(' e ');
      return `Análise de cautela (${score}% de risco): Foram detectados sinais de alerta (${reasons}) no contexto de ${channel}. Embora possa não conter um vírus direto, esse formato é frequentemente usado em engenharia social para testar a vítima antes de pedir um PIX ou dados sensíveis. Valide a informação por fora (ligando ou acessando o site oficial manualmente).`;
    }

    return `Análise concluída com baixo risco aparente (${score}%): Não foram detectados domínios clonados, arquivos executáveis maliciosos (.APK/.EXE) ou roteiros clássicos de extorsão/phishing. Ainda assim, lembre-se de nunca compartilhar códigos de verificação recebidos por SMS e sempre conferir o titular antes de confirmar pagamentos.`;
  }

  // ==========================================================================
  // LEITURA DE PRINT (COMPRESSÃO CANVAS + OCR TESSERACT.JS SOB DEMANDA)
  // ==========================================================================
  function clearAttachedPrint() {
    state.attachedPrint = null;
    if (els.printPreviewBox) els.printPreviewBox.classList.add('hidden');
    if (els.printPreviewImg) els.printPreviewImg.src = '';
    if (els.printFileInput) els.printFileInput.value = '';
  }

  async function handlePrintFile(file) {
    if (!file || !file.type.startsWith('image/')) {
      alert('Por favor, selecione uma imagem válida (print PNG, JPG ou WEBP).');
      return;
    }

    try {
      const processed = await compressImageForAnalysis(file, 1280, 0.84);
      state.attachedPrint = {
        name: file.name || 'Print da conversa',
        dataUrl: processed.dataUrl,
        base64: processed.base64,
        mimeType: processed.mimeType,
        ocrText: null
      };

      if (els.printPreviewImg) els.printPreviewImg.src = processed.dataUrl;
      if (els.printFileName) els.printFileName.textContent = state.attachedPrint.name;
      if (els.printStatusText) els.printStatusText.textContent = 'Pronto! Toque em Verificar Agora';
      if (els.printPreviewBox) els.printPreviewBox.classList.remove('hidden');
    } catch (err) {
      alert('Não foi possível abrir essa imagem. Tente selecionar outro print.');
    }
  }

  function compressImageForAnalysis(file, maxDim, quality) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = reject;
      reader.onload = () => {
        const img = new Image();
        img.onerror = reject;
        img.onload = () => {
          let { width, height } = img;
          if (width > maxDim || height > maxDim) {
            const ratio = Math.min(maxDim / width, maxDim / height);
            width = Math.round(width * ratio);
            height = Math.round(height * ratio);
          }
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, width, height);
          ctx.drawImage(img, 0, 0, width, height);

          const mimeType = 'image/jpeg';
          const dataUrl = canvas.toDataURL(mimeType, quality);
          const base64 = dataUrl.split(',')[1] || '';
          resolve({ dataUrl, base64, mimeType });
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  let tesseractLoadPromise = null;
  function loadTesseractScript() {
    if (window.Tesseract) return Promise.resolve(window.Tesseract);
    if (tesseractLoadPromise) return tesseractLoadPromise;

    tesseractLoadPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
      script.async = true;
      script.onload = () => resolve(window.Tesseract);
      script.onerror = () => {
        tesseractLoadPromise = null;
        reject(new Error('Falha ao carregar motor de leitura de imagem (OCR).'));
      };
      document.head.appendChild(script);
    });
    return tesseractLoadPromise;
  }

  async function extractTextFromPrint(dataUrl, onProgress) {
    const Tesseract = await loadTesseractScript();
    const res = await Tesseract.recognize(dataUrl, 'por', {
      logger: (m) => {
        if (onProgress && m && m.status === 'recognizing text' && typeof m.progress === 'number') {
          onProgress(Math.round(m.progress * 100));
        }
      }
    });
    return (res && res.data && res.data.text ? res.data.text : '')
      .replace(/[ \t]+/g, ' ')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  // ==========================================================================
  // CAMADA 2: INTEGRAÇÃO COM IA GENERATIVA (CLOUDFLARE WORKERS AI / GEMINI API)
  // ==========================================================================
  async function queryExternalAI(rawText, category, channel, heuristicResult, imagePayload) {
    const mode = state.aiConfig.mode;
    if (mode === 'local') return null;

    // 1. Tenta Cloudflare Pages Function / Worker Endpoint (/api/analyze)
    if (mode === 'cloudflare' || mode === 'auto') {
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), imagePayload ? 14000 : 6500);
        const res = await fetch(state.aiConfig.cfEndpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text: rawText,
            category,
            channel,
            heuristicScore: heuristicResult.score,
            imageBase64: imagePayload ? imagePayload.base64 : undefined,
            imageMimeType: imagePayload ? imagePayload.mimeType : undefined
          }),
          signal: controller.signal
        });
        clearTimeout(timeoutId);

        if (res.ok) {
          const data = await res.json();
          if (data && (data.aiVerdict || (Array.isArray(data.evidenceChecks) && data.evidenceChecks.length > 0))) {
            return {
              riskLevel: data.riskLevel || null,
              aiVerdict: data.aiVerdict || null,
              aiScore: typeof data.riskScore === 'number' ? data.riskScore : null,
              threatCategory: data.threatCategory || null,
              headline: data.headline || null,
              signals: Array.isArray(data.signals) ? data.signals : [],
              evidenceChecks: Array.isArray(data.evidenceChecks) ? data.evidenceChecks : [],
              extraTip: data.extraTip || null,
              tips: Array.isArray(data.tips) ? data.tips : [],
              engineName: data.engine || 'Cloudflare Workers AI'
            };
          }
        }
      } catch (_) {
        // Silenciosamente passa para o próximo motor
      }
    }

    // 2. Tenta Google Gemini API Direta (Multimodal: suporta texto + print!)
    if ((mode === 'gemini' || mode === 'auto') && state.aiConfig.geminiKey) {
      try {
        const hasImage = Boolean(imagePayload && imagePayload.base64);
        const prompt = `Você é o motor PRINCIPAL de cibersegurança do aplicativo brasileiro "Escudo Digital".
Analise o conteúdo ${hasImage ? 'e o PRINT DE TELA anexado ' : ''}recebido pelo usuário (categoria: ${category}):
"""
${rawText || '(Apenas imagem/print enviado — analise todo texto e sinais visuais da imagem)'}
"""
${hasImage ? 'Observe também indícios visuais no print: logotipo falso do gov.br/banco em conta comercial recente de WhatsApp, link ".com" se passando por governo (que só usa .gov.br), comprovante PIX adulterado, selo verificado falso, ou pressão psicológica.' : ''}
Responda ESTRITAMENTE em JSON válido com as chaves:
{
  "riskScore": (número de 0 a 100 — acima de 75 para golpes claros),
  "threatCategory": "(nome curto do golpe, ex: Falsa Cobrança Gov.br / Phishing)",
  "headline": "(frase direta de 1 linha sobre o veredito)",
  "aiVerdict": "(explicação clara, amigável e direta em português de até 3 frases sobre por que é ou não golpe/vírus)",
  "signals": [
    { "severity": "danger", "title": "(sinal encontrado)", "detail": "(breve explicação)" }
  ],
  "tips": [
    { "title": "(o que fazer agora)", "desc": "(orientação prática curta)" }
  ]
}`;

        const parts = [{ text: prompt }];
        if (hasImage) {
          parts.push({
            inlineData: {
              mimeType: imagePayload.mimeType || 'image/jpeg',
              data: imagePayload.base64
            }
          });
        }

        const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(state.aiConfig.geminiKey)}`;
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts }],
            generationConfig: { responseMimeType: 'application/json', temperature: 0.2 }
          })
        });

        if (res.ok) {
          const json = await res.json();
          const rawReply = json?.candidates?.[0]?.content?.parts?.[0]?.text;
          if (rawReply) {
            const parsed = JSON.parse(rawReply);
            return {
              aiVerdict: parsed.aiVerdict,
              aiScore: typeof parsed.riskScore === 'number' ? parsed.riskScore : null,
              threatCategory: parsed.threatCategory || null,
              headline: parsed.headline || null,
              signals: Array.isArray(parsed.signals) ? parsed.signals : [],
              extraTip: parsed.extraTip || null,
              tips: Array.isArray(parsed.tips) ? parsed.tips : [],
              engineName: hasImage ? 'Google Gemini Vision AI' : 'Google Gemini AI'
            };
          }
        }
      } catch (_) {
        // Fallback para o motor híbrido local
      }
    }

    return null;
  }

  // ==========================================================================
  // VERIFICAÇÕES TÉCNICAS AO VIVO DE LINK (DNS via DoH + IDADE RDAP)
  // ==========================================================================
  function getRegistrableDomain(hostname) {
    const parts = hostname.toLowerCase().replace(/^www\./, '').split('.');
    if (parts.length <= 2) return parts.join('.');
    const multiPartTlds = ['com.br', 'gov.br', 'org.br', 'net.br', 'edu.br', 'co.uk', 'com.ar', 'com.mx'];
    const lastTwo = parts.slice(-2).join('.');
    if (multiPartTlds.includes(lastTwo) && parts.length >= 3) {
      return parts.slice(-3).join('.');
    }
    return lastTwo;
  }

  async function runClientLiveUrlChecks(hostname) {
    const checks = [];
    let extraScore = 0;
    const extraSignals = [];
    const rootDomain = getRegistrableDomain(hostname);

    const fetchWithTimeout = async (url, options = {}, ms = 3500) => {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), ms);
      try {
        return await fetch(url, { ...options, signal: ctrl.signal });
      } finally {
        clearTimeout(t);
      }
    };

    // 1. Consulta DNS ao vivo via Cloudflare DoH (suporta CORS no navegador)
    const dnsTask = (async () => {
      try {
        const res = await fetchWithTimeout(
          `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(hostname)}&type=A`,
          { headers: { Accept: 'application/dns-json' } },
          3500
        );
        if (!res.ok) throw new Error('DoH status');
        const data = await res.json();
        const ips = (data.Answer || []).filter((a) => a.type === 1).map((a) => a.data);
        if (data.Status === 3 || ips.length === 0) {
          checks.push({
            id: 'dns-hosting',
            label: 'DNS e Hospedagem',
            status: 'warn',
            detail: `O domínio "${hostname}" não possui registro DNS ativo no momento (NXDOMAIN ou fora do ar).`,
            edu: 'Sites de golpe frequentemente saem do ar rápido ou são derrubados poucas horas depois.'
          });
        } else {
          checks.push({
            id: 'dns-hosting',
            label: 'DNS e Hospedagem',
            status: 'pass',
            detail: `Domínio ativo resolvendo para IP ${ips[0]}${ips.length > 1 ? ` (+${ips.length - 1})` : ''}.`,
            edu: 'Confirma que o endereço está registrado e aponta para um servidor real na internet.'
          });
        }
      } catch (_) {
        checks.push({
          id: 'dns-hosting',
          label: 'DNS e Hospedagem',
          status: 'info',
          detail: 'Consulta DNS ao vivo indisponível neste dispositivo/rede.',
          edu: 'Verifica se o servidor do site está ativo na internet.'
        });
      }
    })();

    // 2. Consulta Idade do Domínio via RDAP público (Registro.br para .br, rdap.org para globais)
    const rdapTask = (async () => {
      try {
        const rdapUrl = rootDomain.endsWith('.br')
          ? `https://rdap.registro.br/domain/${encodeURIComponent(rootDomain)}`
          : `https://rdap.org/domain/${encodeURIComponent(rootDomain)}`;
        const res = await fetchWithTimeout(rdapUrl, { headers: { Accept: 'application/rdap+json, application/json' } }, 3800);
        if (!res.ok) throw new Error('RDAP status');
        const rdap = await res.json();
        const events = Array.isArray(rdap.events) ? rdap.events : [];
        const regEvent = events.find((e) => e.eventAction === 'registration');
        if (regEvent && regEvent.eventDate) {
          const created = new Date(regEvent.eventDate);
          const ageDays = Math.max(0, Math.floor((Date.now() - created.getTime()) / (1000 * 60 * 60 * 24)));
          const createdBr = created.toLocaleDateString('pt-BR');
          if (ageDays < 90) {
            extraScore += 36;
            extraSignals.push({
              severity: 'danger',
              title: `Domínio recém-criado (${ageDays} dias — criado em ${createdBr})`,
              detail: `Sites registrados há menos de 3 meses (${rootDomain}) são o principal indício de páginas temporárias criadas para aplicar golpes.`
            });
            checks.push({
              id: 'domain-age',
              label: 'Idade do domínio',
              status: 'fail',
              detail: `Criado há apenas ${ageDays} dias (${createdBr}) — domínio muito recente!`,
              edu: 'Golpistas registram domínios novos toda semana; empresas legítimas costumam ter domínios antigos.'
            });
          } else if (ageDays < 365) {
            extraScore += 12;
            checks.push({
              id: 'domain-age',
              label: 'Idade do domínio',
              status: 'warn',
              detail: `Registrado há ${Math.floor(ageDays / 30)} meses (em ${createdBr}).`,
              edu: 'Domínios com menos de 1 ano merecem atenção extra antes de compras ou cadastros.'
            });
          } else {
            const years = Math.floor(ageDays / 365);
            checks.push({
              id: 'domain-age',
              label: 'Idade do domínio',
              status: 'pass',
              detail: `Domínio antigo: registrado há ${years} ano${years > 1 ? 's' : ''} (em ${createdBr}).`,
              edu: 'Domínios ativos há anos têm menor probabilidade de serem sites descartáveis.'
            });
          }
        } else {
          throw new Error('No registration event');
        }
      } catch (_) {
        checks.push({
          id: 'domain-age',
          label: 'Idade do domínio',
          status: 'info',
          detail: `Não foi possível consultar a data de registro de "${rootDomain}" diretamente do navegador.`,
          edu: 'Domínios recém-criados (< 90 dias) são fortemente associados a phishing.'
        });
      }
    })();

    await Promise.all([dnsTask, rdapTask]);
    return { checks, extraScore, extraSignals };
  }

  // ==========================================================================
  // ORQUESTRADOR DE ANÁLISE E RENDERIZAÇÃO NA INTERFACE
  // ==========================================================================
  async function runFullAnalysis() {
    const typedText = els.scamInput.value.trim();
    const hasPrint = Boolean(state.attachedPrint);
    const profileFlags = getSelectedProfileFlags();
    const hasAnyCheckbox = Object.values(profileFlags).some(Boolean);

    if (!typedText && !hasPrint && !hasAnyCheckbox) {
      els.scamInput.focus();
      els.scamInput.placeholder = '⚠️ Cole um link/texto ou toque em "Print" para enviar uma imagem...';
      return;
    }

    // Mostra card de resultado em estado de carregamento
    els.secResults.classList.remove('hidden');
    els.resultContent.classList.add('hidden');
    els.loadingState.classList.remove('hidden');
    els.loadingStepText.textContent = hasPrint
      ? 'Lendo texto do print (OCR)...'
      : 'Analisando sinais de golpe, links e IA...';

    els.secResults.scrollIntoView({ behavior: 'smooth', block: 'start' });

    // OCR no navegador se houver print anexado
    let ocrText = '';
    if (hasPrint) {
      if (state.attachedPrint.ocrText !== null) {
        ocrText = state.attachedPrint.ocrText;
      } else {
        try {
          if (els.printStatusText) els.printStatusText.textContent = 'Lendo texto da imagem...';
          ocrText = await extractTextFromPrint(state.attachedPrint.dataUrl, (pct) => {
            els.loadingStepText.textContent = `Lendo texto do print (${pct}%)...`;
            if (els.printStatusText) els.printStatusText.textContent = `Lendo texto (${pct}%)...`;
          });
          state.attachedPrint.ocrText = ocrText;
          if (els.printStatusText) {
            els.printStatusText.textContent = ocrText
              ? 'Texto extraído do print com sucesso'
              : 'Imagem pronta (sem texto nítido detectado)';
          }
        } catch (_) {
          state.attachedPrint.ocrText = '';
          if (els.printStatusText) els.printStatusText.textContent = 'Leitura OCR indisponível (verifique a internet)';
        }
      }
    }

    els.loadingStepText.textContent = 'Executando verificações técnicas de domínio e IA...';

    const combinedText = [typedText, ocrText].filter(Boolean).join('\n\n').trim();

    // Camada 1: Heurística + Typosquatting + Sinais Locais
    const result = analyzeHeuristics(combinedText, state.category, state.channel, profileFlags);

    if (hasPrint) {
      if (ocrText) {
        result.entities.unshift({
          type: 'Texto lido do print (OCR)',
          value: ocrText.length > 220 ? ocrText.slice(0, 220) + '…' : ocrText
        });
      } else {
        result.entities.unshift({
          type: 'Print analisado',
          value: `${state.attachedPrint.name} (pouco texto legível na imagem)`
        });
      }
    }

    // Camada 2 (em paralelo): Verificações ao vivo de URL (DNS + RDAP) + IA Externa / Cloudflare Edge
    const primaryHost = result.extractedHosts && result.extractedHosts[0] ? result.extractedHosts[0].hostname : null;
    const imagePayload = hasPrint
      ? { base64: state.attachedPrint.base64, mimeType: state.attachedPrint.mimeType }
      : null;

    const [liveUrlRes, aiResponse] = await Promise.all([
      primaryHost ? runClientLiveUrlChecks(primaryHost) : Promise.resolve(null),
      queryExternalAI(combinedText, state.category, state.channel, result, imagePayload),
      new Promise((resolve) => setTimeout(resolve, hasPrint ? 200 : 350))
    ]);

    // Mescla verificações ao vivo do navegador (DNS + Idade RDAP)
    if (liveUrlRes) {
      result.evidenceChecks.push(...liveUrlRes.checks);
      if (liveUrlRes.extraSignals.length > 0) {
        result.signals.unshift(...liveUrlRes.extraSignals);
      }
      if (liveUrlRes.extraScore > 0 && result.level !== 'unknown') {
        result.score = Math.min(99, result.score + liveUrlRes.extraScore);
        if (result.score >= 60) {
          result.level = 'high';
          result.levelLabel = 'ALTO RISCO';
          result.headline = 'Provável golpe';
        } else if (result.score >= 25 && result.level === 'safe') {
          result.level = 'warn';
          result.levelLabel = 'RISCO MÉDIO';
          result.headline = 'Tenha cuidado';
        }
      }
    }

    // Mescla verificações da Cloudflare Edge + Parecer Principal da IA (Gemini / Workers AI)
    if (aiResponse) {
      if (Array.isArray(aiResponse.evidenceChecks) && aiResponse.evidenceChecks.length > 0) {
        aiResponse.evidenceChecks.forEach((edgeChk) => {
          const idx = result.evidenceChecks.findIndex((c) => c.id === edgeChk.id);
          if (idx >= 0) {
            if (result.evidenceChecks[idx].status === 'info' || edgeChk.status !== 'info') {
              result.evidenceChecks[idx] = edgeChk;
            }
          } else {
            result.evidenceChecks.push(edgeChk);
          }
        });
      }

      if (aiResponse.aiVerdict) {
        result.aiVerdict = aiResponse.aiVerdict;
        result.aiEngineName = aiResponse.engineName;

        if (aiResponse.riskLevel === 'unknown' && result.score < 20) {
          result.level = 'unknown';
          result.levelLabel = 'INCONCLUSIVO';
          result.headline = aiResponse.headline || 'Não dá para ter certeza';
          result.threatCategory = null;
        } else if (aiResponse.aiScore !== null) {
          result.score = Math.min(99, Math.max(5, Math.round(Math.max(aiResponse.aiScore, result.score))));
          if (result.score >= 60) {
            result.level = 'high';
            result.levelLabel = 'ALTO RISCO';
            result.headline = aiResponse.headline || 'Provável golpe';
            result.subheadline = 'Esta mensagem ou link apresenta sinais fortes de golpe ou vírus. Não clique nem faça transferências.';
          } else if (result.score >= 25) {
            result.level = 'warn';
            result.levelLabel = 'RISCO MÉDIO';
            result.headline = aiResponse.headline || 'Tenha cuidado';
            result.subheadline = 'Encontramos sinais suspeitos que merecem atenção. Confirme por um canal oficial.';
          } else {
            result.level = 'safe';
            result.levelLabel = 'BAIXO RISCO';
            result.headline = aiResponse.headline || 'Sem sinais fortes de golpe';
          }
        }

        if (aiResponse.threatCategory) {
          result.threatCategory = aiResponse.threatCategory;
        }

        if (aiResponse.signals && aiResponse.signals.length > 0) {
          const cleanedAiSignals = aiResponse.signals
            .filter((s) => s && s.title)
            .map((s) => ({
              severity: ['danger', 'warning', 'safe'].includes(s.severity) ? s.severity : 'warning',
              title: s.title,
              detail: s.detail || ''
            }));
          const keptLocal = result.signals.filter((s) => s.severity !== 'safe' || result.score < 25);
          result.signals = [...cleanedAiSignals, ...keptLocal].slice(0, 6);
        }

        if (aiResponse.tips && aiResponse.tips.length > 0) {
          result.tips = aiResponse.tips.filter((t) => t && t.title).slice(0, 3);
        } else if (aiResponse.extraTip && aiResponse.extraTip.title) {
          result.tips.unshift(aiResponse.extraTip);
          result.tips = result.tips.slice(0, 3);
        }
      }
    } else if (hasPrint && ocrText) {
      result.aiEngineName = 'OCR Local + Escudo Neural';
    }

    state.lastResult = result;
    const historyLabel = typedText || (ocrText ? `📷 ${ocrText}` : `📷 ${state.attachedPrint ? state.attachedPrint.name : 'Análise de Perfil'}`);
    saveToHistory(historyLabel, result);

    els.loadingState.classList.add('hidden');
    renderResult(result);
  }

  function renderResult(r) {
    els.resultContent.classList.remove('hidden');

    // 1. Atualiza Verdict Banner (4 níveis + Medidor de 3 segmentos)
    els.riskBanner.className = `risk-banner risk-${r.level}`;
    els.riskLevelBadge.textContent = r.levelLabel;
    els.resultHeadline.textContent = r.headline;
    els.resultSubheadline.textContent = r.subheadline;

    if (r.level === 'unknown') {
      els.riskMeter.classList.add('hidden');
      els.riskPercentPill.classList.add('hidden');
      els.threatCategoryWrap.classList.add('hidden');
    } else {
      els.riskMeter.classList.remove('hidden');
      els.riskPercentPill.classList.remove('hidden');
      els.riskPercentPill.textContent = `${r.score}% risco`;
      if (r.threatCategory) {
        els.threatCategoryWrap.classList.remove('hidden');
        els.threatCategoryBadge.textContent = r.threatCategory;
      } else {
        els.threatCategoryWrap.classList.add('hidden');
      }
    }

    // 2. O que fazer agora (PRIMEIRO — prioridade máxima para quem está em dúvida)
    els.preventionTipsList.innerHTML = '';
    r.tips.forEach((tip, index) => {
      const card = document.createElement('div');
      card.className = 'tip-card';

      const num = document.createElement('span');
      num.className = 'tip-num';
      num.textContent = `${index + 1}`;

      const body = document.createElement('div');
      body.className = 'tip-body';
      const strong = document.createElement('strong');
      strong.textContent = tip.title;
      const p = document.createElement('p');
      p.textContent = tip.desc;

      body.appendChild(strong);
      body.appendChild(p);
      card.appendChild(num);
      card.appendChild(body);
      els.preventionTipsList.appendChild(card);
    });

    // 3. Por que achamos isso (oculto se vazio/inconclusivo)
    if (r.signals && r.signals.length > 0 && r.level !== 'unknown') {
      els.signalsSection.classList.remove('hidden');
      els.signalsList.innerHTML = '';
      r.signals.forEach((sig) => {
        const li = document.createElement('li');
        li.className = `signal-item signal-${sig.severity}`;
        const iconMap = { danger: '🚨', warning: '⚠️', safe: '✅' };

        const iconSpan = document.createElement('span');
        iconSpan.className = 'signal-icon';
        iconSpan.textContent = iconMap[sig.severity] || '⚠️';

        const textDiv = document.createElement('div');
        textDiv.className = 'signal-text';
        const strong = document.createElement('strong');
        strong.textContent = sig.title;
        const desc = document.createElement('span');
        desc.textContent = sig.detail;

        textDiv.appendChild(strong);
        textDiv.appendChild(desc);
        li.appendChild(iconSpan);
        li.appendChild(textDiv);
        els.signalsList.appendChild(li);
      });
    } else {
      els.signalsSection.classList.add('hidden');
    }

    // 4. Painel expansível "Verificações do link (X OK · Y atenção)"
    if (r.evidenceChecks && r.evidenceChecks.length > 0) {
      els.linkChecksAccordion.classList.remove('hidden');
      const okCount = r.evidenceChecks.filter((c) => c.status === 'pass').length;
      const alertCount = r.evidenceChecks.filter((c) => c.status === 'warn' || c.status === 'fail').length;
      els.linkChecksCount.textContent = `${okCount} OK · ${alertCount} ${alertCount === 1 ? 'atenção' : 'atenções'}`;
      // Abre automaticamente se houver falhas graves, mantém compacto se tudo OK
      els.linkChecksAccordion.open = alertCount > 0;

      els.linkChecksList.innerHTML = '';
      const statusMeta = {
        pass: { icon: '✅', tag: 'OK' },
        warn: { icon: '⚠️', tag: 'Atenção' },
        fail: { icon: '🚨', tag: 'Perigo' },
        info: { icon: 'ℹ️', tag: 'Info' }
      };

      r.evidenceChecks.forEach((chk) => {
        const meta = statusMeta[chk.status] || statusMeta.info;
        const row = document.createElement('div');
        row.className = `check-row status-${chk.status}`;

        const badge = document.createElement('span');
        badge.className = 'check-badge';
        badge.textContent = meta.icon;

        const body = document.createElement('div');
        body.className = 'check-body';

        const titleLine = document.createElement('div');
        titleLine.className = 'check-title-line';
        const strong = document.createElement('strong');
        strong.textContent = chk.label;
        const tag = document.createElement('span');
        tag.className = 'check-status-tag';
        tag.textContent = meta.tag;
        titleLine.appendChild(strong);
        titleLine.appendChild(tag);

        const detail = document.createElement('span');
        detail.className = 'check-detail';
        detail.textContent = chk.detail;

        body.appendChild(titleLine);
        body.appendChild(detail);

        if (chk.edu) {
          const edu = document.createElement('span');
          edu.className = 'check-edu';
          edu.textContent = chk.edu;
          body.appendChild(edu);
        }

        row.appendChild(badge);
        row.appendChild(body);
        els.linkChecksList.appendChild(row);
      });
    } else {
      els.linkChecksAccordion.classList.add('hidden');
    }

    // 5. Resumo da IA
    els.aiEngineBadge.textContent = r.aiEngineName;
    els.aiVerdictText.textContent = r.aiVerdict;

    // 6. Itens analisados (OCR, Links, PIX)
    if (r.entities && r.entities.length > 0) {
      els.extractedEntitiesBox.classList.remove('hidden');
      els.entitiesList.innerHTML = '';
      r.entities.forEach((ent) => {
        const div = document.createElement('div');
        div.className = 'entity-item';
        const spanType = document.createElement('strong');
        spanType.textContent = ent.type + ':';
        const codeVal = document.createElement('code');
        codeVal.textContent = ent.value;
        div.appendChild(spanType);
        div.appendChild(codeVal);
        els.entitiesList.appendChild(div);
      });
    } else {
      els.extractedEntitiesBox.classList.add('hidden');
    }
  }

  // --- Histórico Local ---
  function saveToHistory(inputSnippet, result) {
    const item = {
      id: Date.now(),
      snippet: inputSnippet.slice(0, 90),
      score: result.score,
      level: result.level,
      category: result.threatCategory,
      time: new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
    };
    state.history.unshift(item);
    state.history = state.history.slice(0, 6);
    localStorage.setItem('ed_history', JSON.stringify(state.history));
    renderHistory();
  }

  function renderHistory() {
    if (!state.history || state.history.length === 0) {
      if (els.secHistory) els.secHistory.classList.add('hidden');
      els.historyList.innerHTML = '';
      return;
    }

    if (els.secHistory) els.secHistory.classList.remove('hidden');
    els.historyList.innerHTML = '';
    state.history.forEach((item) => {
      const row = document.createElement('div');
      row.className = 'history-row';
      row.title = 'Clique para carregar novamente no analisador';

      const snippet = document.createElement('span');
      snippet.className = 'history-snippet';
      snippet.textContent = item.snippet;

      const meta = document.createElement('div');
      meta.className = 'history-meta';

      const badge = document.createElement('span');
      badge.className = 'category-badge';
      badge.textContent = `${item.score}% Risco • ${item.time}`;

      meta.appendChild(badge);
      row.appendChild(snippet);
      row.appendChild(meta);

      row.addEventListener('click', () => {
        els.scamInput.value = item.snippet;
        runFullAnalysis();
      });

      els.historyList.appendChild(row);
    });
  }

  document.addEventListener('DOMContentLoaded', init);
})();
