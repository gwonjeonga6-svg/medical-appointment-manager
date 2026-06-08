export interface Message {
  role: 'system' | 'user' | 'assistant'
  content: string
}

export async function callOpenRouter(
  apiKey: string,
  messages: Message[],
  signal?: AbortSignal
): Promise<string> {
  // Remove any non-ASCII / non-ISO-8859-1 characters that break HTTP headers
  const cleanKey = apiKey.replace(/[^\x20-\x7E]/g, '').trim()
  const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${cleanKey}`,
      'Content-Type': 'application/json',
      'HTTP-Referer': typeof window !== 'undefined' ? window.location.origin : 'https://medical-appointment.vercel.app',
      'X-Title': 'Medical Appointment Manager',
    },
    body: JSON.stringify({
      model: 'openrouter/auto',
      messages,
      temperature: 0.7,
      max_tokens: 1000,
    }),
    signal,
  })

  if (!response.ok) {
    const err = await response.text()
    throw new Error(`OpenRouter 오류 (${response.status}): ${err}`)
  }

  const data = await response.json()
  return data.choices?.[0]?.message?.content ?? ''
}

export const SYSTEM_PROMPT = `You are a medical appointment scheduling assistant for a Korean hospital. Your job is to analyze patient inquiries and suggest appointment slots. Always respond in Korean. Do not provide medical diagnoses — focus only on scheduling.`

export const CONFIRM_SYSTEM_PROMPT = `당신은 병원 진료 예약 관리 AI입니다. 친절하고 전문적인 어조로 한국어로만 응답하세요. 의학적 진단은 하지 않습니다.`

export function buildAnalysisPrompt(userMessage: string, availableSlots: string): string {
  return `아래 환자 문의를 분석하고, 가용 시간대 중 최적의 3개를 선택해 JSON으로만 응답하세요.

환자 문의: "${userMessage}"

예약 가능한 시간대:
${availableSlots}

응답 형식 (JSON만, 다른 텍스트나 마크다운 없이):
{"understanding":"환자 문의 한 줄 요약","suggestedSlotIds":["ID1","ID2","ID3"],"message":"환자에게 전달할 친절한 안내 메시지 2~3문장"}`
}
