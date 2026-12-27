export class AppError extends Error {
  status: number
  code: string
  extra?: Record<string, unknown>
  constructor(status: number, code: string, message: string, extra?: Record<string, unknown>) {
    super(message)
    this.status = status
    this.code = code
    this.extra = extra
  }
}
export const notFound = () => new AppError(404, 'not_found', 'Không tìm thấy hồ sơ hoặc bạn không có quyền xem')
export const forbidden = (m = 'Bạn không có quyền thực hiện thao tác này') => new AppError(403, 'forbidden', m)
export const invalid = (m: string, extra?: Record<string, unknown>) => new AppError(422, 'invalid', m, extra)
export const conflict = (m = 'Hồ sơ vừa được người khác cập nhật. Hãy tải lại để xem bản mới trước khi sửa.') =>
  new AppError(409, 'conflict', m)
