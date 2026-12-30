/*
 * Página do Pix: mostra o código que veio no link, depois do #, com um botão para copiar.
 * Essa parte do endereço não é enviada ao servidor, e a página não tem permissão
 * (Content-Security-Policy) para enviar dados a lugar nenhum. Nada é gravado.
 * Valor e nome são lidos do próprio código: o link não consegue mostrar um valor e copiar outro.
 */
(function () {
  'use strict';

  // ---------- Leitura do código ----------
  /** Campos EMV: ID (2) + tamanho (2) + valor. Devolve null se sobrar, faltar ou repetir algo. */
  function lerCampos(texto) {
    const campos = {};
    let i = 0;
    while (i < texto.length) {
      const inicio = /^(\d\d)(\d\d)$/.exec(texto.slice(i, i + 4));
      if (!inicio) return null;
      const valor = texto.slice(i + 4, i + 4 + Number(inicio[2]));
      if (valor.length !== Number(inicio[2]) || campos['c' + inicio[1]] !== undefined) return null;
      campos['c' + inicio[1]] = valor;
      i += 4 + valor.length;
    }
    return campos;
  }

  function crc16(texto) {
    let crc = 0xffff;
    for (let i = 0; i < texto.length; i++) {
      crc ^= texto.charCodeAt(i) << 8;
      for (let b = 0; b < 8; b++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
    return crc.toString(16).toUpperCase().padStart(4, '0');
  }

  /** Aceita só o Pix que o app gera: chave, valor em reais e nome de quem recebe. */
  function lerPix(codigo) {
    if (codigo.length > 400 || !/^[ -~]+$/.test(codigo)) return null;
    const c = lerCampos(codigo);
    if (!c || c.c00 !== '01' || c.c53 !== '986' || c.c58 !== 'BR') return null;
    if (codigo.slice(-8, -4) !== '6304' || c.c63 !== crc16(codigo.slice(0, -4))) return null;
    const conta = lerCampos(c.c26 || '');
    if (!conta || conta.c00 !== 'br.gov.bcb.pix' || !/^\S{1,77}$/.test(conta.c01 || '')) return null;
    if (!/^\d{1,9}\.\d\d$/.test(c.c54 || '') || !/^[A-Za-z0-9 ]{1,25}$/.test(c.c59 || '')) return null;
    const centavos = Number(c.c54.replace('.', ''));
    if (!centavos) return null;
    return { codigo: codigo, centavos: centavos, nome: c.c59 };
  }

  /** O que vem depois do # é o código em base64 próprio para links. */
  function lerLink(hash) {
    const texto = hash.replace(/^#/, '');
    if (!/^[A-Za-z0-9_-]{1,600}$/.test(texto)) return null;
    try {
      return lerPix(atob(texto.replace(/-/g, '+').replace(/_/g, '/')));
    } catch (e) {
      return null;
    }
  }

  const formatarReais = (centavos) =>
    `R$ ${String(Math.floor(centavos / 100)).replace(/\B(?=(\d{3})+$)/g, '.')},${String(centavos % 100).padStart(2, '0')}`;

  // ---------- Página ----------
  const el = (id) => document.getElementById(id);

  function mostrar() {
    const pix = lerLink(location.hash);
    el('pix').hidden = !pix;
    el('invalido').hidden = !!pix;
    el('resultado').textContent = '';
    el('valor').textContent = pix ? formatarReais(pix.centavos) : '';
    el('nome').textContent = pix ? pix.nome : '';
    el('codigo').value = pix ? pix.codigo : '';
  }

  /** Para navegadores sem a cópia moderna. */
  function copiarSelecionando() {
    el('codigo').focus();
    el('codigo').setSelectionRange(0, el('codigo').value.length);
    try {
      return document.execCommand('copy');
    } catch (e) {
      return false;
    }
  }

  /** O próprio botão tocado responde "Copiado" e volta ao texto dele. */
  function responder(botao) {
    const rotulo = botao.querySelector('span');
    if (!botao.dataset.texto) botao.dataset.texto = rotulo.textContent;
    rotulo.textContent = 'Copiado';
    clearTimeout(Number(botao.dataset.espera));
    botao.dataset.espera = String(setTimeout(() => { rotulo.textContent = botao.dataset.texto; }, 3000));
  }

  async function copiar(evento) {
    const botao = evento.currentTarget;
    let copiou = false;
    try {
      await navigator.clipboard.writeText(el('codigo').value);
      copiou = true;
    } catch (e) {
      copiou = copiarSelecionando();
    }
    if (copiou) responder(botao);
    el('resultado').textContent = copiou
      ? 'Código copiado. Agora abra o aplicativo do seu banco.'
      : 'Não deu para copiar sozinho. Segure o dedo no código no fim da página e toque em Copiar.';
  }

  el('copiar').addEventListener('click', copiar);
  el('copiar-menor').addEventListener('click', copiar);
  window.addEventListener('hashchange', mostrar);
  mostrar();
})();
