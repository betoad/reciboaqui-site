/*
 * Gerador de recibo do site. Tudo acontece no navegador: a página não tem permissão
 * (Content-Security-Policy) para enviar dados a lugar nenhum e não grava nada.
 * O valor por extenso segue as mesmas regras de src/utils/valorPorExtenso.ts do app.
 */
(function () {
  'use strict';

  // ---------- Valor por extenso ----------
  const UNIDADES = ['', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove', 'dez', 'onze', 'doze', 'treze',
    'quatorze', 'quinze', 'dezesseis', 'dezessete', 'dezoito', 'dezenove'];
  const DEZENAS = ['', '', 'vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa'];
  const CENTENAS = ['', 'cento', 'duzentos', 'trezentos', 'quatrocentos', 'quinhentos', 'seiscentos', 'setecentos', 'oitocentos', 'novecentos'];

  function ate999(n) {
    if (n === 100) return 'cem';
    const partes = [];
    const resto = n % 100;
    if (n >= 100) partes.push(CENTENAS[Math.floor(n / 100)]);
    if (resto >= 20) {
      partes.push(DEZENAS[Math.floor(resto / 10)]);
      if (resto % 10) partes.push(UNIDADES[resto % 10]);
    } else if (resto) partes.push(UNIDADES[resto]);
    return partes.join(' e ');
  }

  /** Inteiro de 1 a 999.999.999. */
  function inteiroPorExtenso(n) {
    const milhoes = Math.floor(n / 1e6);
    const milhares = Math.floor(n / 1000) % 1000;
    const unidades = n % 1000;
    const grupos = [];
    if (milhoes) grupos.push([milhoes, `${ate999(milhoes)} ${milhoes === 1 ? 'milhão' : 'milhões'}`]);
    if (milhares) grupos.push([milhares, milhares === 1 ? 'mil' : `${ate999(milhares)} mil`]);
    if (unidades) grupos.push([unidades, ate999(unidades)]);
    return grupos.reduce((texto, [valor, parte], i) => {
      if (!i) return parte;
      const usaE = i === grupos.length - 1 && (valor < 100 || valor % 100 === 0);
      return texto + (usaE ? ' e ' : ' ') + parte;
    }, '');
  }

  function valorPorExtenso(centavosTotal) {
    const reais = Math.floor(centavosTotal / 100);
    const centavos = centavosTotal % 100;
    const partes = [];
    if (reais) {
      const de = reais >= 1e6 && reais % 1e6 === 0 ? 'de ' : '';
      partes.push(`${inteiroPorExtenso(reais)} ${de}${reais === 1 ? 'real' : 'reais'}`);
    }
    if (centavos) partes.push(`${ate999(centavos)} ${centavos === 1 ? 'centavo' : 'centavos'}`);
    return partes.join(' e ') || 'zero reais';
  }

  // ---------- Máscaras e validação ----------
  const formatarReais = (centavos) =>
    `R$ ${String(Math.floor(centavos / 100)).replace(/\B(?=(\d{3})+$)/g, '.')},${String(centavos % 100).padStart(2, '0')}`;

  /** Só letras e números: desde julho de 2026 o CNPJ novo pode ter letras. */
  const limparDocumento = (texto) => texto.toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, 14);
  const ehCpf = (d) => /^\d{0,11}$/.test(d);

  function formatarDocumento(texto) {
    const d = limparDocumento(texto);
    const [cortes, sinais] = ehCpf(d) ? [[3, 6, 9], ['.', '.', '-']] : [[2, 5, 8, 12], ['.', '.', '/', '-']];
    return [...d].map((c, i) => (cortes.includes(i) ? sinais[cortes.indexOf(i)] + c : c)).join('');
  }

  function documentoValido(texto) {
    const d = limparDocumento(texto);
    if (/^(.)\1+$/.test(d)) return false;
    const digito = (base, pesoMaximo) => {
      let peso = 2;
      let soma = 0;
      for (let i = base.length - 1; i >= 0; i--) {
        soma += (base.charCodeAt(i) - 48) * peso;
        peso = peso === pesoMaximo ? 2 : peso + 1;
      }
      return soma % 11 < 2 ? 0 : 11 - (soma % 11);
    };
    const confere = (tamanho, pesoMaximo) => {
      const base = d.slice(0, tamanho);
      const primeiro = digito(base, pesoMaximo);
      return d.slice(tamanho) === `${primeiro}${digito(base + primeiro, pesoMaximo)}`;
    };
    if (/^\d{11}$/.test(d)) return confere(9, 11);
    return /^[0-9A-Z]{12}\d{2}$/.test(d) && confere(12, 9);
  }

  const dataBR = (iso) => iso.split('-').reverse().join('/');
  function hoje() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  // ---------- Desenho do recibo ----------
  const L = 1080;
  const M = 64;
  const FONTE = 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
  const COR = { verde: '#10B981', floresta: '#064E3B', texto: '#0F172A', texto2: '#475569', apagado: '#64748B', borda: '#E2E8F0' };
  const tela = document.createElement('canvas');
  const ctx = tela.getContext('2d');
  const fonte = (tamanho, peso) => { ctx.font = `${peso || 400} ${tamanho}px ${FONTE}`; };

  /** Espaço que não quebra linha: mantém juntos "R$ 1.500,00" e "CPF 000...". */
  const juntos = (texto) => texto.replace(/ /g, '\u00a0');

  /** Quebra em linhas só no espaço comum; palavra maior que a linha é cortada. */
  function quebrar(texto, largura) {
    const linhas = [];
    let atual = '';
    for (let palavra of texto.split(/ +/).filter(Boolean)) {
      if (ctx.measureText(atual ? `${atual} ${palavra}` : palavra).width <= largura) {
        atual = atual ? `${atual} ${palavra}` : palavra;
        continue;
      }
      if (atual) linhas.push(atual);
      while (ctx.measureText(palavra).width > largura) {
        let n = palavra.length - 1;
        while (n > 1 && ctx.measureText(palavra.slice(0, n)).width > largura) n--;
        linhas.push(palavra.slice(0, n));
        palavra = palavra.slice(n);
      }
      atual = palavra;
    }
    if (atual) linhas.push(atual);
    return linhas;
  }

  /** Percorre o recibo. Com `pintar` falso só mede; devolve a altura total. */
  function percorrer(r, pintar) {
    let y = 0;
    const bloco = (texto, { x = M, largura = L - 2 * M, tamanho, peso, cor = COR.texto, linha = 1.35, lado = 'left' }) => {
      fonte(tamanho, peso);
      ctx.textAlign = lado;
      ctx.fillStyle = cor;
      for (const parte of quebrar(texto, largura)) {
        y += tamanho * linha;
        if (pintar) ctx.fillText(parte, x, y - tamanho * (linha - 1) / 2 - tamanho * 0.2);
      }
    };
    const risco = (x1, x2, cor, espessura) => {
      if (!pintar) return;
      ctx.fillStyle = cor;
      ctx.fillRect(x1, y, x2 - x1, espessura);
    };

    if (pintar) {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, L, tela.height);
      ctx.fillStyle = COR.verde;
      ctx.fillRect(0, 0, L, 18);
    }

    // Emissor à esquerda, título à direita
    y = 62;
    bloco('RECIBO', { x: L - M, lado: 'right', tamanho: 50, peso: 800, cor: COR.floresta });
    const fimTitulo = y;
    y = 66;
    bloco(r.emissor || 'Seu nome ou empresa', { largura: 640, tamanho: 42, peso: 800, cor: r.emissor ? COR.floresta : COR.apagado });
    if (r.docEmissor) { y += 4; bloco(r.docEmissor, { largura: 640, tamanho: 31, cor: COR.texto2 }); }
    y = Math.max(y, fimTitulo) + 48;

    // Valor
    bloco(formatarReais(r.centavos), { tamanho: 88, peso: 800, linha: 1.15, cor: r.centavos ? COR.texto : COR.apagado });
    if (r.centavos) { y += 6; bloco(`(${valorPorExtenso(r.centavos)})`, { tamanho: 36, cor: COR.texto2 }); }
    y += 36;

    const pagador = (r.cliente || '[nome do cliente]') + (r.docCliente ? `, ${juntos(r.docCliente)}` : '');
    const quantia = r.centavos ? `${juntos(formatarReais(r.centavos))} (${valorPorExtenso(r.centavos)})` : '[valor]';
    const referente = (r.descricao || '[serviço ou produto]').replace(/[.\s]+$/, '');
    bloco(`Recebi de ${pagador}, a quantia de ${quantia}, referente a ${referente}.`, { tamanho: 38, linha: 1.5 });
    y += 36;

    for (const [rotulo, valor] of [['Forma de pagamento', r.forma], ['Data do pagamento', r.data ? dataBR(r.data) : '[data]']]) {
      risco(M, L - M, COR.borda, 3);
      y += 20;
      const topo = y;
      bloco(rotulo, { tamanho: 34, cor: COR.texto2 });
      y = topo;
      bloco(valor, { x: L - M, lado: 'right', tamanho: 34, peso: 600 });
      y += 20;
    }
    risco(M, L - M, COR.borda, 3);

    // Local, data e assinatura
    y += 36;
    if (r.data) bloco((r.cidade ? `${r.cidade}, ` : '') + dataBR(r.data), { tamanho: 34, cor: COR.texto2 });
    y += 130;
    risco(L / 2 - 290, L / 2 + 290, COR.texto, 3);
    y += 12;
    bloco(r.emissor || 'Assinatura', { x: L / 2, largura: 720, lado: 'center', tamanho: 32, cor: r.emissor ? COR.texto : COR.apagado });

    // Marca
    y += 48;
    risco(M, L - M, COR.borda, 3);
    y += 24;
    bloco('Gerado com ReciboAqui • reciboaqui.com.br', { x: L / 2, lado: 'center', tamanho: 29, peso: 600, cor: COR.texto2 });
    return Math.ceil(y + 32);
  }

  // ---------- Formulário ----------
  const $ = (id) => document.getElementById(id);
  const imagem = $('recibo');
  const aviso = $('aviso');
  let centavos = 0;

  const lerTexto = (id) => $(id).value.replace(/\s+/g, ' ').trim();
  function lerDocumento(id) {
    const d = limparDocumento($(id).value);
    if (!d) return '';
    return `${ehCpf(d) ? 'CPF' : 'CNPJ'} ${formatarDocumento(d)}`;
  }

  function atualizar() {
    const r = {
      emissor: lerTexto('emissor'), docEmissor: lerDocumento('doc-emissor'),
      cliente: lerTexto('cliente'), docCliente: lerDocumento('doc-cliente'),
      centavos, descricao: lerTexto('descricao'), forma: $('forma').value, data: $('data').value, cidade: lerTexto('cidade'),
    };
    tela.width = L;
    tela.height = percorrer(r, false);
    percorrer(r, true);
    imagem.height = tela.height;
    imagem.src = tela.toDataURL('image/png');
    imagem.alt = centavos && r.cliente
      ? `Recibo de ${formatarReais(centavos)}, pago por ${r.cliente}, referente a ${r.descricao || 'descrição não preenchida'}.`
      : 'Prévia do recibo. Preencha os campos para completar.';
    $('extenso').textContent = centavos ? valorPorExtenso(centavos) : 'O valor por extenso aparece aqui.';
  }

  function mostrarErro(id, texto) {
    $(`erro-${id}`).textContent = texto;
    $(`erro-${id}`).hidden = !texto;
    if (texto) $(id).setAttribute('aria-invalid', 'true');
    else $(id).removeAttribute('aria-invalid');
  }

  function avisar(texto, falta) {
    aviso.textContent = texto;
    aviso.classList.toggle('falta', !!falta);
  }

  const erroDocumento = (id) =>
    limparDocumento($(id).value) && !documentoValido($(id).value) ? 'Confira o número: falta algo ou um dígito está errado.' : '';

  function validar() {
    const erros = {
      emissor: lerTexto('emissor') ? '' : 'Escreva o seu nome ou o da empresa.',
      'doc-emissor': erroDocumento('doc-emissor'),
      cliente: lerTexto('cliente') ? '' : 'Escreva o nome de quem pagou.',
      'doc-cliente': erroDocumento('doc-cliente'),
      valor: centavos ? '' : 'Digite o valor recebido.',
      descricao: lerTexto('descricao') ? '' : 'Diga o que foi pago.',
      data: $('data').value ? '' : 'Escolha a data.',
    };
    for (const id of Object.keys(erros)) mostrarErro(id, erros[id]);
    const primeiro = Object.keys(erros).find((id) => erros[id]);
    if (!primeiro) return true;
    avisar('Falta completar ou corrigir os campos marcados em vermelho.', true);
    $(primeiro).focus();
    $(primeiro).scrollIntoView({ block: 'center' });
    return false;
  }

  function arquivo() {
    const bytes = Uint8Array.from(atob(tela.toDataURL('image/png').split(',')[1]), (c) => c.charCodeAt(0));
    const nome = lerTexto('cliente').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
    return new File([bytes], `Recibo-${nome || 'cliente'}.png`, { type: 'image/png' });
  }

  function baixar() {
    const f = arquivo();
    const link = document.createElement('a');
    link.href = URL.createObjectURL(f);
    link.download = f.name;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 60000);
    avisar('Se a imagem não baixar, toque e segure o recibo acima e escolha salvar.');
  }

  $('formulario').addEventListener('submit', (e) => e.preventDefault());
  $('formulario').addEventListener('input', (e) => {
    const campo = e.target;
    if (campo.id === 'valor') {
      centavos = Number(campo.value.replace(/\D/g, '').slice(0, 11));
      campo.value = centavos ? formatarReais(centavos) : '';
      campo.setSelectionRange(campo.value.length, campo.value.length);
    }
    if (campo.id.startsWith('doc-')) {
      const noFim = campo.selectionStart === campo.value.length;
      if (noFim) campo.value = formatarDocumento(campo.value);
    }
    if ($(`erro-${campo.id}`)) mostrarErro(campo.id, '');
    avisar('Confira os dados antes de enviar.');
    atualizar();
  });
  for (const id of ['doc-emissor', 'doc-cliente']) {
    $(id).addEventListener('blur', () => {
      $(id).value = formatarDocumento($(id).value);
      mostrarErro(id, erroDocumento(id));
    });
  }

  $('enviar').addEventListener('click', async () => {
    if (!validar()) return;
    try {
      await navigator.share({ files: [arquivo()] });
    } catch (erro) {
      if (erro.name !== 'AbortError') baixar();
    }
  });
  $('baixar').addEventListener('click', () => { if (validar()) baixar(); });
  $('limpar').addEventListener('click', () => {
    // O nome e o documento de quem recebeu continuam, para o próximo recibo.
    for (const id of ['cliente', 'doc-cliente', 'valor', 'descricao']) $(id).value = '';
    centavos = 0;
    for (const id of ['emissor', 'doc-emissor', 'cliente', 'doc-cliente', 'valor', 'descricao', 'data']) mostrarErro(id, '');
    avisar('Confira os dados antes de enviar.');
    atualizar();
    $('cliente').focus();
  });

  $('data').value = hoje();
  try {
    $('enviar').hidden = !navigator.canShare({ files: [new File([''], 'recibo.png', { type: 'image/png' })] });
  } catch (_) { /* navegador sem compartilhamento: fica só o baixar */ }
  if ($('enviar').hidden) $('baixar').classList.remove('botao-claro');
  atualizar();
})();
