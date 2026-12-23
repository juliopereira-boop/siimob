// ─── Ler e gravar a1_partners sem encostar na senha ──────────────────────────
//
// POR QUE ESTE ARQUIVO EXISTE
// Sem `select=`, o PostgREST devolve a linha inteira, e a linha do parceiro tem a
// coluna da senha (o hash). O Repasse lia a tabela assim ao abrir: qualquer
// corretor recebia, na aba Rede do navegador, o hash da senha de todos os
// colegas. Toda leitura agora diz quais colunas quer, e a senha não está em
// nenhuma. A gravação também: pedir a linha de volta (return=representation) sem
// `select=` é a mesma leitura, e o banco recusa quando a coluna não é legível.
//
// Tela nova que precise de parceiro usa daqui, ou escreve o próprio `select=`. O
// t-parceiros-colunas reprova leitura ou gravação sem ele.
import { A1 } from './config.js';

export const COLUNAS_PARCEIRO =
  'id,tenant_id,type,name,cpf,email,phone,is_active,approved,permissions,extra,region,empresa_id,perfil_id,created_at';
/** Imobiliária guarda também o site. */
export const COLUNAS_IMOBILIARIA = COLUNAS_PARCEIRO + ',website';

/**
 * As linhas do filtro (o texto que viria depois do "?"). Falha devolve lista
 * vazia, como as telas já faziam.
 *
 * Coluna que o banco deste cliente ainda não tem não pode esvaziar o cadastro
 * inteiro: o SQL é rodado à mão, e entre publicar a tela e rodar o arquivo existe
 * uma janela. O PostgREST diz o nome da coluna que falta; ela sai da lista e a
 * leitura é refeita.
 */
export async function lerParceiros(filtro, colunas = COLUNAS_PARCEIRO) {
  let cols = colunas.split(',');
  for (;;) {
    try {
      const r = await fetch(`${A1.rest('a1_partners')}?${filtro}&select=${cols.join(',')}`, {
        headers: A1.headers()
      });
      const j = await r.json();
      if (r.ok) return Array.isArray(j) ? j : [];
      const falta = /column (?:\w+\.)*"?(\w+)"? does not exist/i.exec((j && j.message) || '');
      if (r.status !== 400 || !falta || !cols.includes(falta[1])) return [];
      cols = cols.filter(c => c !== falta[1]);
    } catch {
      return [];
    }
  }
}

/** O endereço da gravação, pedindo de volta só o que a tela usa. */
export function urlGravarParceiro(id, colunas) {
  const filtro = id ? `id=eq.${encodeURIComponent(id)}&` : '';
  return `${A1.rest('a1_partners')}?${filtro}select=${colunas || (id ? 'id' : COLUNAS_PARCEIRO)}`;
}
