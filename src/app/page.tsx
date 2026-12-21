'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import {
  ArrowRight,
  Sparkles,
  Zap,
  TrendingUp,
  Stethoscope,
  CalendarCheck,
  Bell,
  Users,
  Activity,
  ClipboardCheck,
  HeartPulse,
  MessageCircle,
} from 'lucide-react'
import { GhostCard, Sparkle, CARD_LABEL } from '@/components/landing/ghost-card'
import { FloatingIcon } from '@/components/landing/floating-icon'
import { GlowHover } from '@/components/landing/glow-hover'
import { Wordmark } from '@/components/landing/wordmark'

function formatMoney(v: number) {
  return v.toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    maximumFractionDigits: 0,
  })
}

function jitter(base: number, amount: number, min = -Infinity, max = Infinity) {
  const next = base + (Math.random() - 0.5) * 2 * amount
  return Math.min(max, Math.max(min, next))
}

function toPoints(series: number[]) {
  const step = 140 / (series.length - 1)
  return series.map((y, i) => `${i * step},${y}`).join(' ')
}

export default function Home() {
  const [receita, setReceita] = useState(1250000)
  const [receitaVar, setReceitaVar] = useState(18.5)
  const [receitaSerie, setReceitaSerie] = useState([32, 30, 34, 22, 26, 14, 18, 4])

  const [meta, setMeta] = useState(75)

  const [desempenho, setDesempenho] = useState(92)

  const [evolucao, setEvolucao] = useState(24.7)
  const [evolucaoSerie, setEvolucaoSerie] = useState([36, 30, 32, 20, 24, 16, 20, 6])

  const [funil, setFunil] = useState({ leads: 1250, qualificados: 860, propostas: 320, fechados: 128 })

  const [produtos, setProdutos] = useState([
    { nome: 'Produto A', percent: 38 },
    { nome: 'Produto B', percent: 27 },
    { nome: 'Produto C', percent: 18 },
    { nome: 'Produto D', percent: 17 },
  ])

  useEffect(() => {
    const id = setInterval(() => {
      setReceita((v) => Math.round(jitter(v, v * 0.006)))
      setReceitaVar((v) => Number(jitter(v, 0.6, 5, 30).toFixed(1)))
      setReceitaSerie((serie) => serie.map((y) => jitter(y, 3, 2, 40)))

      setMeta((v) => Math.round(jitter(v, 2, 40, 98)))
      setDesempenho((v) => Math.round(jitter(v, 2, 55, 99)))

      setEvolucao((v) => Number(jitter(v, 0.8, 5, 40).toFixed(1)))
      setEvolucaoSerie((serie) => serie.map((y) => jitter(y, 3, 2, 40)))

      setFunil((f) => ({
        leads: Math.round(jitter(f.leads, 15, 900, 1600)),
        qualificados: Math.round(jitter(f.qualificados, 10, 600, 1000)),
        propostas: Math.round(jitter(f.propostas, 6, 200, 420)),
        fechados: Math.round(jitter(f.fechados, 3, 80, 180)),
      }))

      setProdutos((ps) => ps.map((p) => ({ ...p, percent: Math.round(jitter(p.percent, 2, 8, 45)) })))
    }, 3200)

    return () => clearInterval(id)
  }, [])

  const metaValor = Math.round((meta / 100) * 1000000)

  return (
    <main className="relative min-h-screen overflow-hidden bg-[var(--background)] text-[var(--foreground)]">
      {/* Grid sutil, com respiração lenta */}
      <motion.div
        className="absolute inset-0 bg-[linear-gradient(to_right,rgba(109,74,208,0.05)_1px,transparent_1px),linear-gradient(to_bottom,rgba(109,74,208,0.05)_1px,transparent_1px)] bg-[size:88px_88px]"
        animate={{ backgroundPosition: ['0px 0px', '88px 88px'] }}
        transition={{ duration: 40, repeat: Infinity, ease: 'linear' }}
      />

      {/* Noise quase imperceptível */}
      <div
        className="absolute inset-0 opacity-[0.05] mix-blend-overlay"
        style={{
          backgroundImage:
            "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='120' height='120'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\")",
        }}
      />

      {/* Aurora — blobs vívidos de profundidade, à deriva, em azul/violeta/rosa */}
      <motion.div
        className="absolute -left-40 -top-40 h-[620px] w-[620px] rounded-full bg-[radial-gradient(circle,rgba(139,102,232,0.18),transparent_70%)] blur-[20px]"
        animate={{ x: [0, 60, -20, 0], y: [0, -40, 25, 0], scale: [1, 1.12, 0.95, 1] }}
        transition={{ duration: 22, repeat: Infinity, ease: 'easeInOut' }}
      />
      <motion.div
        className="absolute -right-32 top-1/4 h-[560px] w-[560px] rounded-full bg-[radial-gradient(circle,rgba(139,102,232,0.16),transparent_70%)] blur-[20px]"
        animate={{ x: [0, -40, 30, 0], y: [0, 30, -25, 0], scale: [1, 0.92, 1.1, 1] }}
        transition={{ duration: 26, repeat: Infinity, ease: 'easeInOut' }}
      />
      <motion.div
        className="absolute bottom-[-260px] left-1/2 h-[560px] w-[780px] -translate-x-1/2 rounded-full bg-[radial-gradient(circle,rgba(139,102,232,0.11),transparent_70%)] blur-[20px]"
        animate={{ x: ['-50%', '-46%', '-54%', '-50%'], scale: [1, 1.06, 0.97, 1] }}
        transition={{ duration: 20, repeat: Infinity, ease: 'easeInOut' }}
      />
      <motion.div
        className="absolute left-1/4 top-1/4 h-[300px] w-[300px] rounded-full bg-[radial-gradient(circle,rgba(139,102,232,0.12),transparent_70%)] blur-[10px]"
        animate={{ x: [0, 30, -15, 0], y: [0, 25, -20, 0] }}
        transition={{ duration: 16, repeat: Infinity, ease: 'easeInOut' }}
      />

      {/* Sparkles */}
      <Sparkle className="left-[10%] top-[22%] h-2.5 w-2.5 sm:block" delay="0.3s" />
      <Sparkle className="right-[8%] bottom-[26%] h-3 w-3 sm:block" delay="1.9s" />
      <Sparkle className="left-[38%] top-[15%] h-3 w-3" delay="0s" />
      <Sparkle className="right-[34%] top-[9%] h-4 w-4" delay="1.4s" />
      <Sparkle className="left-[32%] bottom-[22%] h-3 w-3" delay="2.2s" />
      <Sparkle className="right-[30%] bottom-[16%] h-3.5 w-3.5" delay="0.7s" />
      <Sparkle className="right-[42%] top-[46%] h-2.5 w-2.5" delay="3s" />
      <Sparkle className="left-[6%] top-[52%] h-3.5 w-3.5 md:block" delay="2.6s" />
      <Sparkle className="right-[5%] top-[18%] h-2.5 w-2.5 md:block" delay="1s" />

      {/* Cards abstratos de fundo, simulando o dashboard real — some perto do centro pra não brigar com o texto */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          maskImage: 'radial-gradient(ellipse 52% 58% at center, transparent 15%, black 68%)',
          WebkitMaskImage: 'radial-gradient(ellipse 52% 58% at center, transparent 15%, black 68%)',
        }}
      >
      <GhostCard position="left-6 top-10" rotate="rotate-[-6deg]" delay="0s" width="w-[260px]">
        <div className="flex items-center justify-between">
          <p className={CARD_LABEL}>Receita</p>
          <span className="rounded-full bg-[var(--success)]/10 px-2 py-0.5 text-[10px] font-bold text-[var(--success)]">
            +{receitaVar.toFixed(1)}%
          </span>
        </div>
        <p className="mt-2 text-xl font-black tracking-[-0.02em] text-[var(--foreground)]">{formatMoney(receita)}</p>
        <p className="text-[10px] font-medium text-[var(--muted-foreground)]">vs. mês anterior</p>
        <svg viewBox="0 0 140 44" className="mt-2 h-11 w-full">
          <polyline
            points={toPoints(receitaSerie)}
            fill="none"
            stroke="var(--accent)"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </GhostCard>

      <GhostCard position="right-6 top-10" rotate="rotate-[5deg]" delay="0.8s" width="w-[260px]">
        <p className={CARD_LABEL}>Metas</p>
        <p className="mt-1 text-2xl font-black tracking-[-0.02em] text-[var(--foreground)]">{meta}%</p>
        <p className="text-[10px] font-medium text-[var(--muted-foreground)]">da meta alcançada</p>
        <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-[var(--progress-bg)]">
          <div
            className="h-full rounded-full bg-gradient-to-r from-[#6D4AD0] to-[#9B7BF0]"
            style={{ width: `${meta}%`, transition: 'width 1s ease' }}
          />
        </div>
        <p className="mt-2 text-[10px] font-medium text-[var(--muted-foreground)]">
          {formatMoney(metaValor)} / {formatMoney(1000000)}
        </p>
      </GhostCard>

      <GhostCard position="left-6 top-1/2 -translate-y-1/2" rotate="rotate-[-4deg]" delay="1.6s" width="w-[230px]">
        <p className={CARD_LABEL}>Desempenho</p>
        <div className="relative mt-2 flex h-20 w-20 items-center justify-center self-center">
          <svg viewBox="0 0 80 80" className="h-20 w-20 -rotate-90">
            <circle cx="40" cy="40" r="34" fill="none" stroke="var(--progress-bg)" strokeWidth="8" />
            <circle
              cx="40"
              cy="40"
              r="34"
              fill="none"
              stroke="var(--accent)"
              strokeWidth="8"
              strokeLinecap="round"
              strokeDasharray={2 * Math.PI * 34}
              strokeDashoffset={2 * Math.PI * 34 * (1 - desempenho / 100)}
              style={{ transition: 'stroke-dashoffset 1s ease' }}
            />
          </svg>
          <span className="absolute text-lg font-black text-[var(--foreground)]">{desempenho}%</span>
        </div>
        <p className="mt-2 text-center text-[10px] font-medium text-[var(--muted-foreground)]">da meta mensal</p>
      </GhostCard>

      <GhostCard position="right-6 top-1/2 -translate-y-1/2" rotate="rotate-[4deg]" delay="2.4s" width="w-[260px]">
        <p className={CARD_LABEL}>Evolução de Vendas</p>
        <svg viewBox="0 0 140 44" className="mt-2 h-11 w-full">
          <polyline
            points={toPoints(evolucaoSerie)}
            fill="none"
            stroke="#9B7BF0"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        <div className="mt-2 flex items-baseline justify-between">
          <span className="text-lg font-black text-[#9B7BF0]">+{evolucao.toFixed(1)}%</span>
          <span className="text-[10px] font-medium text-[var(--muted-foreground)]">vs. mês anterior</span>
        </div>
      </GhostCard>

      <GhostCard position="left-6 bottom-10" rotate="rotate-[-5deg]" delay="1.1s" width="w-[290px]">
        <p className={`${CARD_LABEL} mb-3`}>Funil Comercial</p>
        <div className="flex items-center gap-4">
          <div className="flex shrink-0 flex-col items-center gap-1.5">
            <div className="h-2.5 w-[64px] rounded-sm bg-[var(--accent)]/70" />
            <div className="h-2.5 w-[48px] rounded-sm bg-[var(--accent)]/58" />
            <div className="h-2.5 w-[32px] rounded-sm bg-[var(--accent)]/46" />
            <div className="h-2.5 w-[18px] rounded-sm bg-[var(--accent)]/34" />
          </div>
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex items-center justify-between gap-3 text-[11px]">
              <span className="text-[var(--muted-foreground)]">Leads</span>
              <span className="font-bold text-[var(--foreground)]">{funil.leads.toLocaleString('pt-BR')}</span>
            </div>
            <div className="flex items-center justify-between gap-3 text-[11px]">
              <span className="text-[var(--muted-foreground)]">Qualificados</span>
              <span className="font-bold text-[var(--foreground)]">{funil.qualificados.toLocaleString('pt-BR')}</span>
            </div>
            <div className="flex items-center justify-between gap-3 text-[11px]">
              <span className="text-[var(--muted-foreground)]">Propostas</span>
              <span className="font-bold text-[var(--foreground)]">{funil.propostas.toLocaleString('pt-BR')}</span>
            </div>
            <div className="flex items-center justify-between gap-3 text-[11px]">
              <span className="text-[var(--muted-foreground)]">Fechados</span>
              <span className="font-bold text-[var(--foreground)]">{funil.fechados.toLocaleString('pt-BR')}</span>
            </div>
          </div>
        </div>
      </GhostCard>

      <GhostCard position="right-6 bottom-10" rotate="rotate-[6deg]" delay="1.9s" width="w-[280px]">
        <p className={`${CARD_LABEL} mb-3`}>Top Produtos</p>
        <div className="space-y-2">
          {produtos.map((p) => (
            <div key={p.nome} className="flex items-center gap-2 text-[11px]">
              <span className="w-[64px] shrink-0 text-[var(--muted-foreground)]">{p.nome}</span>
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--progress-bg)]">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#6D4AD0] to-[#9B7BF0]"
                  style={{ width: `${p.percent}%`, transition: 'width 1s ease' }}
                />
              </div>
              <span className="w-8 shrink-0 text-right font-bold text-[var(--foreground)]">{p.percent}%</span>
            </div>
          ))}
        </div>
      </GhostCard>

      <GhostCard position="left-[24%] top-[8%]" rotate="rotate-[-3deg]" delay="0.4s" width="w-[200px]">
        <p className={CARD_LABEL}>Conversão</p>
        <p className="mt-1 text-xl font-black tracking-[-0.02em] text-[var(--foreground)]">32%</p>
        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--progress-bg)]">
          <div className="h-full w-[68%] rounded-full bg-gradient-to-r from-[#6D4AD0] to-[#9B7BF0]" />
        </div>
      </GhostCard>

      <GhostCard position="right-[24%] top-[8%]" rotate="rotate-[3deg]" delay="1.3s" width="w-[200px]">
        <p className={CARD_LABEL}>Ticket Médio</p>
        <p className="mt-1 text-xl font-black tracking-[-0.02em] text-[var(--foreground)]">R$ 1.390</p>
        <p className="text-[10px] font-medium text-[var(--muted-foreground)]">por atendimento</p>
      </GhostCard>

      <GhostCard position="left-[22%] bottom-[10%]" rotate="rotate-[4deg]" delay="2.1s" width="w-[200px]">
        <p className={CARD_LABEL}>NPS</p>
        <div className="mt-1 flex items-baseline gap-1">
          <p className="text-xl font-black tracking-[-0.02em] text-[var(--foreground)]">92</p>
          <span className="text-[10px] font-bold text-[var(--success)]">Excelente</span>
        </div>
      </GhostCard>

      <GhostCard position="right-[22%] bottom-[10%]" rotate="rotate-[-4deg]" delay="0.9s" width="w-[200px]">
        <p className={CARD_LABEL}>Ocupação</p>
        <p className="mt-1 text-xl font-black tracking-[-0.02em] text-[var(--foreground)]">78%</p>
        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--progress-bg)]">
          <div className="h-full w-[78%] rounded-full bg-gradient-to-r from-[#6D4AD0] to-[#9B7BF0]" />
        </div>
      </GhostCard>

      {/* Ícones soltos — mais pontos interativos no fundo, sem dados dentro */}
      <FloatingIcon icon={Bell} position="left-1/2 top-[4%] -translate-x-1/2" delay="0.2s" size={48} breakpoint="lg" />
      <FloatingIcon icon={Stethoscope} position="left-[2%] top-[36%]" delay="1.4s" size={56} breakpoint="lg" />
      <FloatingIcon icon={HeartPulse} position="right-[2%] top-[36%]" delay="2.2s" size={56} breakpoint="lg" />
      <FloatingIcon icon={Users} position="left-[15%] top-[64%]" delay="0.6s" size={48} breakpoint="lg" />
      <FloatingIcon icon={Activity} position="right-[15%] top-[64%]" delay="1.8s" size={48} breakpoint="lg" />
      <FloatingIcon icon={ClipboardCheck} position="left-1/2 bottom-[3%] -translate-x-1/2" delay="1s" size={48} breakpoint="lg" />
      <FloatingIcon icon={MessageCircle} position="left-[38%] top-[2%]" delay="2.6s" size={40} breakpoint="xl" />
      <FloatingIcon icon={CalendarCheck} position="right-[38%] top-[2%]" delay="0.4s" size={40} breakpoint="xl" />
      </div>

      <div className="relative flex min-h-screen items-center justify-center px-6 py-16">
        <motion.section
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, ease: 'easeOut' }}
          className="relative z-10 mx-auto w-full max-w-3xl"
        >
          {/* Moldura com gradiente animado — a "borda de vidro premium" do painel central */}
          <div
            className="relative rounded-[38px] border border-[var(--border)] bg-[var(--card)] shadow-[var(--pop-shadow)]"
          >
            {/* Painel de vidro central — o "palco" do hero. Fundo escuro quase
                opaco de propósito: como a borda em gradiente vivo fica a 1.5px
                de distância, um vidro muito transparente deixaria o blur
                "engolir" o painel inteiro com a cor da borda em vez de só
                deixar vazar um brilho sutil nas bordas. */}
            <div className="relative overflow-hidden rounded-[36px] px-7 py-12 sm:px-14 sm:py-16">
              {/* Halo pulsante atrás do título */}
              <div
                aria-hidden
                className="pointer-events-none absolute left-1/2 top-[18%] h-[260px] w-[560px] -translate-x-1/2 rounded-full bg-[radial-gradient(circle,rgba(139,102,232,0.2),transparent_70%)] blur-[50px]"
                style={{ animation: 'halo-pulse 5s ease-in-out infinite' }}
              />

              {/* Brilho de vidro no topo do painel */}
              <div
                aria-hidden
                className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[var(--accent)]/25 to-transparent"
              />

              <div className="relative flex flex-col items-center text-center">
                {/* Selo "Painel Inteligente" — só aparece depois que o
                    "Criare" termina de se formar, como um clarão de luz
                    (nada de card/borda/ícone, só texto com um flash de
                    brilho passando por trás na hora que surge). */}
                <div className="relative mb-7">
                  <motion.span
                    aria-hidden
                    className="pointer-events-none absolute left-1/2 top-1/2 h-14 w-48 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(circle,rgba(139,102,232,0.36),transparent_70%)] blur-xl"
                    initial={{ opacity: 0, scale: 0.4 }}
                    animate={{ opacity: [0, 1, 0], scale: [0.4, 1.3, 1.8] }}
                    transition={{ duration: 1, delay: 1.95, ease: 'easeOut' }}
                  />
                  <motion.p
                    initial={{ opacity: 0, scale: 0.85 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ duration: 0.5, delay: 1.95, ease: 'easeOut' }}
                    className="relative text-[11px] font-semibold uppercase tracking-[0.28em] text-[var(--accent)]"
                  >
                    Painel Inteligente
                  </motion.p>
                </div>

                <Wordmark
                  as="h1"
                  delay={0.15}
                  className="text-6xl font-black leading-[1.1] tracking-[-0.03em] sm:text-7xl md:text-8xl"
                />

                <h2 className="mt-7 max-w-4xl whitespace-normal text-xl font-semibold tracking-[-0.02em] text-[var(--foreground)] sm:whitespace-nowrap sm:text-2xl md:text-3xl">
                  Inteligência para transformar operação em decisão
                </h2>

                <p className="mt-4 max-w-xl text-base text-[var(--muted-foreground)] sm:text-lg">
                  Dados, metas e desempenho em uma visão clara para o crescimento da operação.
                </p>

                <GlowHover magnetic strength={10} className="mt-11 rounded-2xl">
                  <Link
                    href="/login"
                    className="group relative inline-flex items-center gap-2 overflow-hidden rounded-2xl bg-[var(--primary)] shadow-[0_10px_26px_rgba(109,74,208,0.28)] hover:brightness-110 px-10 py-4 text-base font-semibold text-white transition-transform duration-300"
                  >
                    <span className="relative">Acessar painel</span>
                    <ArrowRight size={18} className="relative transition-transform duration-300 group-hover:translate-x-1.5" />
                  </Link>
                </GlowHover>

                {/* Tira de métricas vivas dentro do próprio vidro do hero */}
                <div className="mt-10 grid w-full grid-cols-3 gap-3 sm:max-w-md">
                  {[
                    { label: 'Receita', valor: formatMoney(receita), icon: TrendingUp },
                    { label: 'Meta', valor: `${meta}%`, icon: Sparkles },
                    { label: 'Desempenho', valor: `${desempenho}%`, icon: Zap },
                  ].map(({ label, valor, icon: Icon }) => (
                    <div
                      key={label}
                      className="min-w-0 rounded-2xl border border-[var(--border)] bg-[var(--background)] px-3 py-3 backdrop-blur-md"
                    >
                      <div className="flex items-center justify-center gap-1 text-[var(--accent)]">
                        <Icon size={12} />
                        <span className="text-[9px] font-semibold uppercase tracking-[0.12em] text-[var(--muted-foreground)]">
                          {label}
                        </span>
                      </div>
                      <p className="mt-1 truncate text-xs font-black tracking-[-0.01em] text-[var(--foreground)] sm:text-base">
                        {valor}
                      </p>
                    </div>
                  ))}
                </div>

                <div className="mt-8 flex flex-wrap items-center justify-center gap-2.5">
                  {['Dados em tempo real', 'Funil comercial', 'Metas inteligentes'].map((texto) => (
                    <GlowHover key={texto} className="rounded-full">
                      <span className="inline-flex rounded-full border border-[var(--border)] bg-[var(--background)] px-4 py-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--muted-foreground)] backdrop-blur-sm transition-colors duration-300 group-hover:border-[var(--accent)]/40 group-hover:text-[var(--accent)]">
                        {texto}
                      </span>
                    </GlowHover>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </motion.section>
      </div>
    </main>
  )
}
