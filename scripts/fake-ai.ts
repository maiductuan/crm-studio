/** Máy chủ AI giả để chạy thử giao diện mà không tốn tiền: node scripts/fake-ai.ts, rồi khai báo http://localhost:54330/v1 trong Quản trị. */
import { startFakeAi } from '../tests/fake-ai.ts'

const pick = (s: string, r: RegExp) => r.exec(s)?.[0] ?? ''
const f = await startFakeAi(({ body }) => {
  const system = body.system ?? body.messages[0].content, text = [system, ...body.messages.map((m: any) => m.content)].join('\n'), delay = 1200
  if (text.includes('Trả về trường ok')) return { json: { ok: true } }
  if (text.includes('Tóm tắt hồ sơ')) return { delay, json: { points: [{ group: 'need', text: 'Khách đang tìm giải pháp như ghi trong hồ sơ (câu trả lời mẫu).', refs: ['HS'] }, { group: 'status', text: 'Đã có trao đổi gần nhất với nhân viên phụ trách.', refs: [text.includes('[A1]') ? 'A1' : 'HS'] }, { group: 'blocker', text: 'Ý này dẫn nguồn sai nên phải bị bỏ.', refs: ['A99'] }] } }
  if (text.includes('Gợi ý tối đa 3')) return { delay, json: { steps: [{ title: 'Gọi xác nhận nhu cầu', type: 'call', due_local: '2099-01-02T09:00', reason: 'Khách chưa có lịch hẹn rõ ràng.', refs: ['HS'] }] } }
  if (text.includes('Soạn ')) return { delay, json: { subject: null, body: 'Em chào anh/chị, em gọi để hỏi thêm về nhu cầu mình đang quan tâm.\n\nAnh/chị tiện trao đổi 10 phút vào [thời gian] không ạ?', tips: ['Nói ngắn, hỏi mở.'] } }
  const src = text.split('Văn bản nhân viên vừa dán:')[1]?.split('</du_lieu>')[0] ?? '', line = src.trim().split('\n')[1]?.slice(0, 120) ?? '', phone = pick(src, /\[SDT_\d+\]/), deal = text.includes('chỉ các trường value')
  return { delay, json: { fields: deal ? [{ field: 'value', value: '99000000', evidence: line }] : [{ field: 'name', value: 'Khách từ văn bản', evidence: line }, ...(phone ? [{ field: 'phone', value: phone, evidence: phone }] : [])], activity: { type: 'note', body: `Nội dung: ${line}`, evidence: line }, tasks: [{ title: 'Gọi lại cho khách', type: 'call', due_local: null, evidence: line }], tags: [] } }
}, Number(process.env.FAKE_AI_PORT ?? 54330))
console.log(`AI giả đang chạy tại ${f.url}/v1`)
