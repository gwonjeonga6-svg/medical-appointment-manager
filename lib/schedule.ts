export interface TimeSlot {
  id: string
  dateStr: string
  dayLabel: string
  startTime: string
  endTime: string
  isBooked: boolean
}

export interface Appointment {
  id: string
  slotId: string
  dateStr: string
  dayLabel: string
  startTime: string
  endTime: string
  patientName: string
  symptoms: string
  bookedAt: string
}

const DAY_NAMES = ['일', '월', '화', '수', '목', '금', '토']

function deterministicHash(str: string): number {
  let hash = 0
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i)
    hash = (hash << 5) - hash + char
    hash = hash & hash
  }
  return Math.abs(hash)
}

export function generateWeekSlots(referenceDate: Date): TimeSlot[] {
  const slots: TimeSlot[] = []
  const times: [string, string][] = [
    ['09:00', '09:30'], ['09:30', '10:00'],
    ['10:00', '10:30'], ['10:30', '11:00'],
    ['11:00', '11:30'], ['11:30', '12:00'],
    ['13:00', '13:30'], ['13:30', '14:00'],
    ['14:00', '14:30'], ['14:30', '15:00'],
    ['15:00', '15:30'], ['15:30', '16:00'],
    ['16:00', '16:30'], ['16:30', '17:00'],
  ]

  for (let d = 0; d < 7; d++) {
    const date = new Date(referenceDate)
    date.setDate(referenceDate.getDate() + d)
    const dow = date.getDay()
    if (dow === 0 || dow === 6) continue

    const year = date.getFullYear()
    const month = String(date.getMonth() + 1).padStart(2, '0')
    const day = String(date.getDate()).padStart(2, '0')
    const dateStr = `${year}-${month}-${day}`
    const dayLabel = `${month}/${day}(${DAY_NAMES[dow]})`

    times.forEach(([start, end]) => {
      const id = `${dateStr}-${start}`
      const hash = deterministicHash(id)
      const isBooked = hash % 4 === 0

      slots.push({ id, dateStr, dayLabel, startTime: start, endTime: end, isBooked })
    })
  }

  return slots
}

export function loadAppointments(): Appointment[] {
  if (typeof window === 'undefined') return []
  try {
    const raw = localStorage.getItem('medical_appointments')
    return raw ? JSON.parse(raw) : []
  } catch {
    return []
  }
}

export function saveAppointment(appt: Appointment): void {
  if (typeof window === 'undefined') return
  const existing = loadAppointments()
  existing.push(appt)
  localStorage.setItem('medical_appointments', JSON.stringify(existing))
}

export function loadApiKey(): string {
  if (typeof window === 'undefined') return ''
  return localStorage.getItem('openrouter_api_key') || ''
}

export function saveApiKey(key: string): void {
  if (typeof window === 'undefined') return
  localStorage.setItem('openrouter_api_key', key)
}
