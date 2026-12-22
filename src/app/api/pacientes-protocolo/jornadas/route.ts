export const dynamic = 'force-dynamic'

// Visão das jornadas: junta os leads com etiqueta de protocolo, o texto da
// jornada salvo do Kommo e a agenda da Amplimed (operados do Dr. Rodolpho).
// Somente leitura: não grava nada em lugar nenhum.

import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { requireSession } from '@/lib/require-session'
import { requireProtocoloGate } from '@/lib/require-protocolo-gate'
import { montarPreviaPosOperatorio, type Atendimento } from '@/lib/jornada'

const kommo = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { db: { schema: 'kommo' } },
)

type Lead = {
  id: number
  name: string | null
  contact_id: number | null
  contact_name: string | null
  medico: string | null
  Produto: string | null
  tag: string | null
  pipeline_id: string | null
  is_deleted: boolean | null
}

type LinhaAgenda = {
  'Cód paciente': string | number
  Paciente: string | null
  Procedimento: string | null
  Status: string | null
  'Data e hora Agendada': string | null
}

const COLUNAS_LEAD = 'id, name, contact_id, contact_name, medico, Produto, tag, pipeline_id, is_deleted'
const COLUNAS_AGENDA = '"Cód paciente", "Paciente", "Procedimento", "Status", "Data e hora Agendada"'

// O Supabase devolve no máximo 1000 linhas por consulta
async function paginar<T>(
  consulta: (de: number, ate: number) => PromiseLike<{ data: unknown; error: unknown }>
): Promise<T[]> {
  const todas: T[] = []
  for (let de = 0; ; de += 1000) {
    const { data, error } = await consulta(de, de + 999)
    if (error) throw error
    const linhas = (data ?? []) as T[]
    todas.push(...linhas)
    if (linhas.length < 1000) return todas
  }
}

function normalizar(texto: string) {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .toLowerCase()
    .trim()
}

// "COMPLEMENTO - PERNAS PLENAS - Maria da Silva" -> "Maria da Silva"
function nomeDoLead(lead: Lead) {
  const partes = (lead.name || '').split(/\s*[-–—]\s+|\s+[-–—]\s*/)
  const ultimo = partes[partes.length - 1]?.trim()
  if (partes.length > 1 && ultimo && ultimo.includes(' ')) return ultimo
  return lead.contact_name || lead.name || `Lead ${lead.id}`
}

function dataDaAgenda(valor: string | null) {
  const m = (valor || '').match(/^(\d{2})\/(\d{2})\/(\d{4})/)
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null
}

export async function GET(req: NextRequest) {
  const auth = await requireSession(req)
  if (!auth.ok) return auth.response

  const gate = await requireProtocoloGate(req)
  if (!gate.ok) return gate.response

  try {
    const [comTag, jornadas, vendasRodolpho, cirurgias] = await Promise.all([
      paginar<Lead>((de, ate) =>
        kommo.from('leads').select(COLUNAS_LEAD).ilike('tag', '%PROTOCOLO%').order('id').range(de, ate)
      ),
      paginar<{ lead_id: number; descritivo: string; atualizado_em: string }>((de, ate) =>
        kommo.from('lead_jornada').select('lead_id, descritivo, atualizado_em').order('lead_id').range(de, ate)
      ),
      paginar<Lead>((de, ate) =>
        kommo
          .from('leads')
          .select(COLUNAS_LEAD)
          .eq('pipeline_id', 'VENDAS')
          .ilike('medico', '%RODOLPHO%')
          .order('id')
          .range(de, ate)
      ),
      paginar<LinhaAgenda>((de, ate) =>
        kommo
          .from('amplimed')
          .select(COLUNAS_AGENDA)
          .ilike('Profissional', '%Rodolpho%')
          .ilike('Procedimento', 'cirurgia%')
          .eq('Status', 'Finalizado')
          .range(de, ate)
      ),
    ])

    // A Amplimed deixa algumas linhas sem código de paciente (vazio no filtro
    // derruba a consulta inteira): essas são buscadas pelo nome.
    const codigos = [...new Set(cirurgias.map((c) => c['Cód paciente']).filter((c) => c != null))]
    const nomesSemCodigo = [
      ...new Set(cirurgias.filter((c) => c['Cód paciente'] == null && c.Paciente).map((c) => c.Paciente!)),
    ]
    const buscarAgenda = (coluna: string, valores: (string | number)[]) =>
      valores.length
        ? paginar<LinhaAgenda>((de, ate) =>
            kommo
              .from('amplimed')
              .select(COLUNAS_AGENDA)
              .ilike('Profissional', '%Rodolpho%')
              .in(coluna, valores)
              .range(de, ate)
          )
        : Promise.resolve([] as LinhaAgenda[])
    const agenda = (
      await Promise.all([buscarAgenda('Cód paciente', codigos), buscarAgenda('Paciente', nomesSemCodigo)])
    ).flat()

    // Leads que têm jornada salva mas não têm etiqueta de protocolo
    const conhecidos = new Map<number, Lead>()
    for (const lead of [...comTag, ...vendasRodolpho]) conhecidos.set(lead.id, lead)
    const faltando = jornadas.map((j) => j.lead_id).filter((id) => !conhecidos.has(id))
    if (faltando.length) {
      const { data, error } = await kommo.from('leads').select(COLUNAS_LEAD).in('id', faltando)
      if (error) throw error
      for (const lead of (data ?? []) as Lead[]) conhecidos.set(lead.id, lead)
    }

    const jornadaPorLead = new Map(jornadas.map((j) => [j.lead_id, j]))
    const chaveDoLead = (l: Lead) => (l.contact_id ? `c${l.contact_id}` : `l${l.id}`)

    // Um paciente por contato, só com quem tem etiqueta ou jornada
    const grupos = new Map<string, Lead[]>()
    for (const lead of conhecidos.values()) {
      if (lead.is_deleted) continue
      const temTag = /protocolo/i.test(lead.tag || '')
      if (!temTag && !jornadaPorLead.has(lead.id)) continue
      const chave = chaveDoLead(lead)
      grupos.set(chave, [...(grupos.get(chave) ?? []), lead])
    }

    const pacientes = new Map(
      [...grupos].map(([chave, leads]) => {
        const comJornada = leads
          .filter((l) => jornadaPorLead.has(l.id))
          .sort((a, b) =>
            jornadaPorLead.get(b.id)!.atualizado_em.localeCompare(jornadaPorLead.get(a.id)!.atualizado_em)
          )
        const principal = comJornada[0] ?? leads[leads.length - 1]
        const etiquetas = leads.map((l) => (l.tag || '').toUpperCase()).join(', ')

        return [
          chave,
          {
            chave,
            leadId: principal.id,
            nome: nomeDoLead(principal),
            medico: principal.medico,
            produtos: [...new Set(leads.map((l) => l.Produto).filter(Boolean))] as string[],
            encerrado: etiquetas.includes('ENCERRADO') && !etiquetas.includes('EM ANDAMENTO'),
            cancelado: etiquetas.includes('CANCELADO') && !etiquetas.includes('EM ANDAMENTO'),
            jornada: comJornada[0] ? jornadaPorLead.get(comJornada[0].id)!.descritivo : null,
            previa: null as string | null,
          },
        ]
      })
    )

    // Operados do Dr. Rodolpho: monta a prévia e junta pelo nome ao lead
    const porPaciente = new Map<string, { nome: string; atendimentos: Atendimento[] }>()
    for (const linha of agenda) {
      const data = dataDaAgenda(linha['Data e hora Agendada'])
      if (!data) continue
      // Agrupa pelo nome, que existe mesmo quando o código falta
      const codigo = normalizar(linha.Paciente || '') || String(linha['Cód paciente'])
      const atual = porPaciente.get(codigo) ?? { nome: linha.Paciente || '', atendimentos: [] }
      atual.atendimentos.push({ data, procedimento: linha.Procedimento || '', status: linha.Status || '' })
      porPaciente.set(codigo, atual)
    }

    const vendas = [...vendasRodolpho]
      .filter((l) => !l.is_deleted)
      .sort((a, b) => b.id - a.id)
      .map((l) => ({ lead: l, nome: normalizar(l.name || '') }))

    for (const [codigo, { nome, atendimentos }] of porPaciente) {
      const previa = montarPreviaPosOperatorio(atendimentos)
      if (!previa) continue
      const alvo = normalizar(nome)
      const venda = alvo ? vendas.find((v) => v.nome.includes(alvo)) : undefined
      const chave = venda ? chaveDoLead(venda.lead) : `a${codigo}`
      const existente = pacientes.get(chave)

      if (existente) {
        existente.previa = previa
        continue
      }

      pacientes.set(chave, {
        chave,
        leadId: venda?.lead.id ?? 0,
        nome: nome || 'Sem nome',
        medico: 'DR. RODOLPHO REIS',
        produtos: venda?.lead.Produto ? [venda.lead.Produto] : [],
        encerrado: false,
        cancelado: false,
        jornada: null,
        previa,
      })
    }

    // Até quando a agenda importada da Amplimed vai
    const agendaAte = agenda
      .map((l) => dataDaAgenda(l['Data e hora Agendada']))
      .filter(Boolean)
      .sort()
      .pop()

    return NextResponse.json({ ok: true, pacientes: [...pacientes.values()], agendaAte: agendaAte ?? null })
  } catch (error) {
    console.error('[api/pacientes-protocolo/jornadas GET]', error)
    return NextResponse.json({ ok: false, error: 'Erro ao buscar as jornadas' }, { status: 500 })
  }
}
