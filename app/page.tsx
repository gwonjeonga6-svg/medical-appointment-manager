'use client'

import { useState, useEffect, useRef, useCallback } from 'react'
import {
  Calendar,
  MessageSquare,
  CheckCircle,
  Send,
  KeyRound,
  X,
  Clock,
  User,
  AlertCircle,
  Sparkles,
  ChevronRight,
  Trash2,
} from 'lucide-react'
import clsx from 'clsx'
import {
  TimeSlot,
  Appointment,
  generateWeekSlots,
  loadAppointments,
  saveAppointment,
  loadApiKey,
  saveApiKey,
} from '@/lib/schedule'
import { callOpenRouter, SYSTEM_PROMPT, CONFIRM_SYSTEM_PROMPT, buildAnalysisPrompt, Message } from '@/lib/openrouter'

// ─── Types ────────────────────────────────────────────────────────────────────

interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
}

type Step = 1 | 2 | 3

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatTime(t: string) {
  const [h, m] = t.split(':')
  const hour = Number(h)
  const suffix = hour < 12 ? '오전' : '오후'
  const h12 = hour <= 12 ? hour : hour - 12
  return `${suffix} ${h12}:${m}`
}

function uid() {
  return Math.random().toString(36).slice(2)
}

// ─── API Key Modal ─────────────────────────────────────────────────────────────

function ApiKeyModal({
  onSave,
  onClose,
}: {
  onSave: (key: string) => void
  onClose: () => void
}) {
  const [value, setValue] = useState('')

  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-6 animate-slide-up">
        <div className="flex items-center gap-3 mb-4">
          <div className="w-10 h-10 bg-blue-100 rounded-full flex items-center justify-center">
            <KeyRound className="w-5 h-5 text-blue-600" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-gray-900">OpenRouter API 키 설정</h2>
            <p className="text-sm text-gray-500">AI 기능을 사용하려면 API 키가 필요합니다</p>
          </div>
        </div>

        <div className="bg-blue-50 rounded-xl p-3 mb-4 text-sm text-blue-700">
          <strong>openrouter/auto</strong> 모델을 사용합니다.{' '}
          <a
            href="https://openrouter.ai/keys"
            target="_blank"
            rel="noopener noreferrer"
            className="underline font-medium"
          >
            openrouter.ai/keys
          </a>
          에서 발급받으세요.
        </div>

        <input
          type="password"
          placeholder="sk-or-..."
          value={value}
          onChange={(e) => setValue(e.target.value)}
          className="w-full border border-gray-300 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400 mb-4"
          onKeyDown={(e) => e.key === 'Enter' && value.trim() && onSave(value.trim())}
          autoFocus
        />

        <div className="flex gap-3">
          <button
            onClick={onClose}
            className="flex-1 px-4 py-2.5 border border-gray-200 rounded-xl text-sm text-gray-600 hover:bg-gray-50 transition-colors"
          >
            취소
          </button>
          <button
            onClick={() => value.trim() && onSave(value.trim())}
            disabled={!value.trim()}
            className="flex-1 px-4 py-2.5 bg-blue-600 text-white rounded-xl text-sm font-medium hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            저장 후 시작
          </button>
        </div>
      </div>
    </div>
  )
}

// ─── Step Indicator ────────────────────────────────────────────────────────────

function StepIndicator({ step }: { step: Step }) {
  const steps = [
    { num: 1, icon: MessageSquare, label: '문의 인식' },
    { num: 2, icon: Calendar, label: '일정 확인' },
    { num: 3, icon: CheckCircle, label: '예약 확정' },
  ]

  return (
    <div className="flex items-center justify-center gap-0 mb-8">
      {steps.map((s, i) => {
        const Icon = s.icon
        const isActive = step === s.num
        const isDone = step > s.num

        return (
          <div key={s.num} className="flex items-center">
            <div className="flex flex-col items-center gap-1">
              <div
                className={clsx(
                  'w-10 h-10 rounded-full flex items-center justify-center transition-all duration-300',
                  isActive && 'bg-blue-600 text-white shadow-lg shadow-blue-200',
                  isDone && 'bg-green-500 text-white',
                  !isActive && !isDone && 'bg-gray-100 text-gray-400'
                )}
              >
                {isDone ? <CheckCircle className="w-5 h-5" /> : <Icon className="w-5 h-5" />}
              </div>
              <span
                className={clsx(
                  'text-xs font-medium whitespace-nowrap',
                  isActive && 'text-blue-600',
                  isDone && 'text-green-500',
                  !isActive && !isDone && 'text-gray-400'
                )}
              >
                {s.label}
              </span>
            </div>
            {i < steps.length - 1 && (
              <div
                className={clsx(
                  'w-16 h-0.5 mx-2 mb-4 transition-all duration-500',
                  step > s.num ? 'bg-green-400' : 'bg-gray-200'
                )}
              />
            )}
          </div>
        )
      })}
    </div>
  )
}

// ─── Chat Panel ────────────────────────────────────────────────────────────────

function ChatPanel({
  messages,
  isLoading,
  step,
  onSend,
  selectedSlot,
  onConfirm,
  onReset,
}: {
  messages: ChatMessage[]
  isLoading: boolean
  step: Step
  onSend: (text: string) => void
  selectedSlot: TimeSlot | null
  onConfirm: (patientName: string) => void
  onReset: () => void
}) {
  const [input, setInput] = useState('')
  const [patientName, setPatientName] = useState('')
  const scrollRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight
    }
  }, [messages, isLoading])

  const handleSend = () => {
    if (!input.trim() || isLoading) return
    onSend(input.trim())
    setInput('')
  }

  return (
    <div className="bg-white rounded-2xl shadow-sm border border-blue-100 flex flex-col h-[600px]">
      {/* Header */}
      <div className="flex items-center justify-between px-5 py-4 border-b border-blue-50">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 bg-blue-600 rounded-full flex items-center justify-center">
            <Sparkles className="w-4 h-4 text-white" />
          </div>
          <div>
            <p className="font-semibold text-gray-900 text-sm">AI 예약 도우미</p>
            <p className="text-xs text-green-500 font-medium">● 온라인</p>
          </div>
        </div>
        <button
          onClick={onReset}
          className="p-1.5 hover:bg-gray-100 rounded-lg transition-colors text-gray-400 hover:text-gray-600"
          title="처음부터 다시"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>

      {/* Messages */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 space-y-3">
        {messages.length === 0 && (
          <div className="flex flex-col items-center justify-center h-full text-center gap-3 text-gray-400">
            <MessageSquare className="w-10 h-10 text-blue-200" />
            <div>
              <p className="font-medium text-gray-500">증상이나 진료 요청을 알려주세요</p>
              <p className="text-xs mt-1">예: &quot;두통이 심해서 이번 주 오후에 진료 받고 싶어요&quot;</p>
            </div>
          </div>
        )}

        {messages.map((m) => (
          <div key={m.id} className={clsx('flex animate-fade-in', m.role === 'user' ? 'justify-end' : 'justify-start')}>
            {m.role === 'assistant' && (
              <div className="w-7 h-7 bg-blue-100 rounded-full flex items-center justify-center mr-2 mt-1 shrink-0">
                <Sparkles className="w-3.5 h-3.5 text-blue-600" />
              </div>
            )}
            <div className={m.role === 'user' ? 'bubble-user' : 'bubble-ai'}>
              <p className="text-sm leading-relaxed whitespace-pre-wrap">{m.content}</p>
            </div>
          </div>
        ))}

        {isLoading && (
          <div className="flex justify-start animate-fade-in">
            <div className="w-7 h-7 bg-blue-100 rounded-full flex items-center justify-center mr-2 mt-1">
              <Sparkles className="w-3.5 h-3.5 text-blue-600" />
            </div>
            <div className="bubble-ai">
              <div className="flex gap-1 items-center h-5">
                {[0, 1, 2].map((i) => (
                  <span
                    key={i}
                    className="w-2 h-2 bg-blue-400 rounded-full animate-bounce"
                    style={{ animationDelay: `${i * 0.15}s` }}
                  />
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Input area */}
      <div className="p-4 border-t border-blue-50">
        {step === 3 && selectedSlot ? (
          <div className="space-y-2">
            <div className="bg-blue-50 rounded-xl p-3 text-sm">
              <p className="text-blue-700 font-medium mb-0.5">선택된 예약 시간</p>
              <p className="text-blue-900 font-bold">
                {selectedSlot.dayLabel} {formatTime(selectedSlot.startTime)}
              </p>
            </div>
            <input
              type="text"
              placeholder="환자 이름을 입력하세요"
              value={patientName}
              onChange={(e) => setPatientName(e.target.value)}
              className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
              onKeyDown={(e) => e.key === 'Enter' && patientName.trim() && onConfirm(patientName.trim())}
            />
            <button
              onClick={() => patientName.trim() && onConfirm(patientName.trim())}
              disabled={!patientName.trim() || isLoading}
              className="w-full bg-green-600 text-white rounded-xl py-2.5 text-sm font-semibold hover:bg-green-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2"
            >
              <CheckCircle className="w-4 h-4" />
              예약 확정하기
            </button>
          </div>
        ) : (
          <div className="flex gap-2">
            <input
              type="text"
              placeholder={step === 1 ? '증상이나 진료 요청을 입력하세요...' : '추가 요청 사항이 있으신가요?'}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={isLoading || step > 1}
              className="flex-1 border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400 disabled:bg-gray-50 disabled:cursor-not-allowed"
              onKeyDown={(e) => e.key === 'Enter' && handleSend()}
            />
            <button
              onClick={handleSend}
              disabled={!input.trim() || isLoading || step > 1}
              className="w-10 h-10 bg-blue-600 text-white rounded-xl flex items-center justify-center hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors shrink-0"
            >
              <Send className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

// ─── Calendar Panel ────────────────────────────────────────────────────────────

function CalendarPanel({
  slots,
  suggestedSlotIds,
  selectedSlotId,
  step,
  onSelectSlot,
}: {
  slots: TimeSlot[]
  suggestedSlotIds: string[]
  selectedSlotId: string | null
  step: Step
  onSelectSlot: (slot: TimeSlot) => void
}) {
  const grouped: Record<string, TimeSlot[]> = {}
  slots.forEach((s) => {
    if (!grouped[s.dateStr]) grouped[s.dateStr] = []
    grouped[s.dateStr].push(s)
  })

  const morningSlots = (slots: TimeSlot[]) => slots.filter((s) => Number(s.startTime.split(':')[0]) < 12)
  const afternoonSlots = (slots: TimeSlot[]) => slots.filter((s) => Number(s.startTime.split(':')[0]) >= 12)

  const getSlotClass = (slot: TimeSlot) => {
    if (slot.isBooked) return 'slot-booked'
    if (slot.id === selectedSlotId) return 'slot-selected'
    if (suggestedSlotIds.includes(slot.id)) return 'slot-suggested'
    return 'slot-available'
  }

  return (
    <div className="bg-white rounded-2xl shadow-sm border border-blue-100 flex flex-col h-[600px]">
      <div className="px-5 py-4 border-b border-blue-50">
        <div className="flex items-center gap-2">
          <Calendar className="w-5 h-5 text-blue-600" />
          <h2 className="font-semibold text-gray-900">예약 가능 일정</h2>
        </div>
        {step >= 2 && (
          <div className="flex items-center gap-3 mt-3 flex-wrap">
            <div className="flex items-center gap-1.5 text-xs text-gray-500">
              <span className="w-3 h-3 rounded bg-green-200 border border-green-300 inline-block" />
              예약 가능
            </div>
            <div className="flex items-center gap-1.5 text-xs text-gray-500">
              <span className="w-3 h-3 rounded bg-blue-500 inline-block" />
              AI 추천
            </div>
            <div className="flex items-center gap-1.5 text-xs text-gray-500">
              <span className="w-3 h-3 rounded bg-indigo-600 inline-block" />
              선택됨
            </div>
            <div className="flex items-center gap-1.5 text-xs text-gray-500">
              <span className="w-3 h-3 rounded bg-gray-200 inline-block" />
              마감
            </div>
          </div>
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {step === 1 ? (
          <div className="flex flex-col items-center justify-center h-full text-center gap-3 text-gray-400">
            <Calendar className="w-10 h-10 text-blue-200" />
            <div>
              <p className="font-medium text-gray-500">문의를 입력하면</p>
              <p className="text-sm">AI가 최적의 예약 시간을 찾아드립니다</p>
            </div>
          </div>
        ) : (
          Object.entries(grouped).map(([dateStr, daySlots]) => (
            <div key={dateStr}>
              <div className="flex items-center gap-2 mb-2">
                <div className="w-2 h-2 rounded-full bg-blue-400" />
                <h3 className="text-xs font-semibold text-gray-600 uppercase tracking-wide">
                  {daySlots[0].dayLabel}
                </h3>
              </div>

              {morningSlots(daySlots).length > 0 && (
                <div className="mb-2">
                  <p className="text-xs text-gray-400 mb-1.5 flex items-center gap-1">
                    <Clock className="w-3 h-3" /> 오전
                  </p>
                  <div className="grid grid-cols-4 gap-1.5">
                    {morningSlots(daySlots).map((slot) => (
                      <button
                        key={slot.id}
                        className={getSlotClass(slot)}
                        disabled={slot.isBooked}
                        onClick={() => !slot.isBooked && step >= 2 && onSelectSlot(slot)}
                      >
                        {slot.startTime}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {afternoonSlots(daySlots).length > 0 && (
                <div>
                  <p className="text-xs text-gray-400 mb-1.5 flex items-center gap-1">
                    <Clock className="w-3 h-3" /> 오후
                  </p>
                  <div className="grid grid-cols-4 gap-1.5">
                    {afternoonSlots(daySlots).map((slot) => (
                      <button
                        key={slot.id}
                        className={getSlotClass(slot)}
                        disabled={slot.isBooked}
                        onClick={() => !slot.isBooked && step >= 2 && onSelectSlot(slot)}
                      >
                        {slot.startTime}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  )
}

// ─── Appointment List ──────────────────────────────────────────────────────────

function AppointmentList({ appointments }: { appointments: Appointment[] }) {
  if (appointments.length === 0) return null

  return (
    <div className="mt-6 bg-white rounded-2xl shadow-sm border border-green-100 overflow-hidden">
      <div className="px-5 py-4 border-b border-green-50 flex items-center gap-2">
        <CheckCircle className="w-5 h-5 text-green-600" />
        <h2 className="font-semibold text-gray-900">확정된 예약 ({appointments.length}건)</h2>
      </div>
      <div className="divide-y divide-gray-50">
        {appointments.map((appt) => (
          <div key={appt.id} className="px-5 py-4 flex items-center gap-4 hover:bg-gray-50 transition-colors">
            <div className="w-10 h-10 bg-green-100 rounded-xl flex items-center justify-center shrink-0">
              <User className="w-5 h-5 text-green-600" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="font-semibold text-gray-900">{appt.patientName}</p>
              <p className="text-sm text-gray-500 truncate">{appt.symptoms}</p>
            </div>
            <div className="text-right shrink-0">
              <p className="text-sm font-semibold text-blue-700">{appt.dayLabel}</p>
              <p className="text-xs text-gray-500">{formatTime(appt.startTime)} ~ {formatTime(appt.endTime)}</p>
            </div>
            <div className="shrink-0">
              <span className="inline-flex items-center gap-1 px-2 py-1 bg-green-100 text-green-700 text-xs rounded-full font-medium">
                <CheckCircle className="w-3 h-3" />
                확정
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

// ─── Main Page ─────────────────────────────────────────────────────────────────

export default function Home() {
  const [apiKey, setApiKey] = useState('')
  const [showApiModal, setShowApiModal] = useState(false)
  const [step, setStep] = useState<Step>(1)
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [slots, setSlots] = useState<TimeSlot[]>([])
  const [suggestedSlotIds, setSuggestedSlotIds] = useState<string[]>([])
  const [selectedSlot, setSelectedSlot] = useState<TimeSlot | null>(null)
  const [appointments, setAppointments] = useState<Appointment[]>([])
  const [isLoading, setIsLoading] = useState(false)
  const [currentSymptoms, setCurrentSymptoms] = useState('')
  const abortRef = useRef<AbortController | null>(null)

  useEffect(() => {
    const envKey = process.env.NEXT_PUBLIC_OPENROUTER_API_KEY ?? ''
    const savedKey = loadApiKey()
    const key = savedKey || envKey
    if (key) {
      setApiKey(key)
      if (!savedKey && envKey) saveApiKey(envKey)
    }
    setSlots(generateWeekSlots(new Date()))
    setAppointments(loadAppointments())
  }, [])

  const addMessage = (role: 'user' | 'assistant', content: string) => {
    setMessages((prev) => [...prev, { id: uid(), role, content }])
  }

  const handleApiKeySave = (key: string) => {
    saveApiKey(key)
    setApiKey(key)
    setShowApiModal(false)
  }

  const handleUserMessage = useCallback(
    async (text: string) => {
      if (!apiKey) {
        setShowApiModal(true)
        return
      }

      setCurrentSymptoms(text)
      addMessage('user', text)
      setIsLoading(true)

      abortRef.current?.abort()
      abortRef.current = new AbortController()

      try {
        const availableSlots = slots
          .filter((s) => !s.isBooked)
          .map((s) => `ID: ${s.id} | ${s.dayLabel} ${formatTime(s.startTime)} ~ ${formatTime(s.endTime)}`)
          .join('\n')

        const analysisPrompt = buildAnalysisPrompt(text, availableSlots)

        const apiMessages: Message[] = [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: analysisPrompt },
        ]

        const response = await callOpenRouter(apiKey, apiMessages, abortRef.current.signal)

        // Parse JSON response — handle plain JSON or ```json ... ``` code blocks
        type ParsedResponse = { understanding: string; suggestedSlotIds: string[]; message: string }
        let parsed: ParsedResponse | null = null
        try {
          // Strip markdown code fences if present, then extract first JSON object
          const stripped = response.replace(/```(?:json)?\s*/gi, '').replace(/```/g, '')
          const jsonMatch = stripped.match(/\{[\s\S]*\}/)
          if (jsonMatch) parsed = JSON.parse(jsonMatch[0]) as ParsedResponse
        } catch {
          parsed = null
        }

        // Filter suggestedSlotIds to only include IDs that actually exist and are available
        if (parsed?.suggestedSlotIds) {
          const availableIds = new Set(slots.filter((s) => !s.isBooked).map((s) => s.id))
          parsed.suggestedSlotIds = parsed.suggestedSlotIds.filter((id) => availableIds.has(id))
        }

        if (parsed && parsed.suggestedSlotIds?.length > 0) {
          setSuggestedSlotIds(parsed.suggestedSlotIds)
          setStep(2)
          addMessage(
            'assistant',
            `${parsed.message}\n\n📅 달력에서 파란색으로 표시된 **AI 추천 시간**을 선택하거나, 원하시는 다른 시간을 직접 선택해 주세요.`
          )
        } else {
          addMessage('assistant', response || '죄송합니다. 응답을 처리하는 중 오류가 발생했습니다. 다시 시도해 주세요.')
        }
      } catch (err: unknown) {
        if ((err as Error).name === 'AbortError') return
        const message = err instanceof Error ? err.message : '알 수 없는 오류'
        addMessage('assistant', `오류가 발생했습니다: ${message}`)
      } finally {
        setIsLoading(false)
      }
    },
    [apiKey, slots]
  )

  const handleSelectSlot = useCallback(
    (slot: TimeSlot) => {
      if (step < 2) return
      setSelectedSlot(slot)
      setStep(3)
      setMessages((prev) => [
        ...prev,
        {
          id: uid(),
          role: 'assistant',
          content: `✅ **${slot.dayLabel} ${formatTime(slot.startTime)}**을 선택하셨습니다.\n\n예약 확정을 위해 환자 이름을 입력해 주세요.`,
        },
      ])
    },
    [step]
  )

  const handleConfirm = useCallback(
    async (patientName: string) => {
      if (!selectedSlot) return
      setIsLoading(true)

      const newAppt: Appointment = {
        id: uid(),
        slotId: selectedSlot.id,
        dateStr: selectedSlot.dateStr,
        dayLabel: selectedSlot.dayLabel,
        startTime: selectedSlot.startTime,
        endTime: selectedSlot.endTime,
        patientName,
        symptoms: currentSymptoms,
        bookedAt: new Date().toISOString(),
      }

      try {
        const confirmMessages: Message[] = [
          { role: 'system', content: CONFIRM_SYSTEM_PROMPT },
          {
            role: 'user',
            content: `환자 ${patientName}님이 ${selectedSlot.dayLabel} ${formatTime(selectedSlot.startTime)} 예약을 확정했습니다. 진료 이유: ${currentSymptoms}. 예약 확정 안내 메시지를 친절하게 2~3문장으로 작성해주세요.`,
          },
        ]

        const confirmMsg = await callOpenRouter(apiKey, confirmMessages)

        saveAppointment(newAppt)
        setAppointments((prev) => [...prev, newAppt])
        setSlots((prev) => prev.map((s) => (s.id === selectedSlot.id ? { ...s, isBooked: true } : s)))

        addMessage('assistant', `🎉 예약이 확정되었습니다!\n\n${confirmMsg}`)
        setStep(1)
        setSelectedSlot(null)
        setSuggestedSlotIds([])
        setCurrentSymptoms('')
        setMessages((prev) => [
          ...prev.slice(-3),
          {
            id: uid(),
            role: 'assistant',
            content: '새로운 예약이 필요하시면 다시 문의해 주세요. 😊',
          },
        ])
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : '알 수 없는 오류'
        addMessage('assistant', `예약 처리 중 오류: ${message}`)
      } finally {
        setIsLoading(false)
      }
    },
    [selectedSlot, currentSymptoms, apiKey]
  )

  const handleReset = () => {
    abortRef.current?.abort()
    setStep(1)
    setMessages([])
    setSuggestedSlotIds([])
    setSelectedSlot(null)
    setCurrentSymptoms('')
    setSlots(generateWeekSlots(new Date()))
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 via-indigo-50 to-white">
      {/* Header */}
      <header className="bg-white border-b border-blue-100 shadow-sm sticky top-0 z-40">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 bg-blue-600 rounded-xl flex items-center justify-center">
              <Calendar className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-gray-900">진료 예약 관리 시스템</h1>
              <p className="text-xs text-gray-500">AI 기반 스마트 예약 서비스</p>
            </div>
          </div>
          <button
            onClick={() => setShowApiModal(true)}
            className={clsx(
              'flex items-center gap-2 px-3 py-2 rounded-xl text-sm font-medium transition-all',
              apiKey
                ? 'bg-green-50 text-green-700 hover:bg-green-100 border border-green-200'
                : 'bg-red-50 text-red-600 hover:bg-red-100 border border-red-200 animate-pulse'
            )}
          >
            {apiKey ? (
              <>
                <KeyRound className="w-4 h-4" />
                API 키 설정됨
              </>
            ) : (
              <>
                <AlertCircle className="w-4 h-4" />
                API 키 필요
              </>
            )}
          </button>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Step indicator */}
        <StepIndicator step={step} />

        {/* Step description */}
        <div className="flex justify-center mb-6">
          <div className="bg-white rounded-full px-5 py-2 shadow-sm border border-blue-100 flex items-center gap-2 text-sm text-gray-600">
            {step === 1 && (
              <>
                <MessageSquare className="w-4 h-4 text-blue-500" />
                <span>증상이나 진료 목적을 알려주시면 AI가 분석합니다</span>
              </>
            )}
            {step === 2 && (
              <>
                <Calendar className="w-4 h-4 text-blue-500" />
                <span>
                  파란색 추천 시간 또는 원하시는 시간을 선택하세요
                </span>
                <ChevronRight className="w-4 h-4 text-gray-400" />
              </>
            )}
            {step === 3 && (
              <>
                <CheckCircle className="w-4 h-4 text-green-500" />
                <span>환자 이름 입력 후 예약을 확정해 주세요</span>
              </>
            )}
          </div>
        </div>

        {/* Main grid */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <ChatPanel
            messages={messages}
            isLoading={isLoading}
            step={step}
            onSend={handleUserMessage}
            selectedSlot={selectedSlot}
            onConfirm={handleConfirm}
            onReset={handleReset}
          />
          <CalendarPanel
            slots={slots}
            suggestedSlotIds={suggestedSlotIds}
            selectedSlotId={selectedSlot?.id ?? null}
            step={step}
            onSelectSlot={handleSelectSlot}
          />
        </div>

        {/* Appointment list */}
        <AppointmentList appointments={appointments} />
      </main>

      {/* API Key Modal */}
      {showApiModal && (
        <ApiKeyModal onSave={handleApiKeySave} onClose={() => setShowApiModal(false)} />
      )}
    </div>
  )
}
