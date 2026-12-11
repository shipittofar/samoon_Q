/** Scan errors never end as a bare "did not work": upload failures and unknown answers keep their reason. */
import { describe, expect, it } from 'vitest'
import { DirectUploadError } from '@/lib/upload-errors'
import { scanError } from '@/services/menu-scan.service'

describe('scanError', () => {
  it('reads a failed upload', () => {
    const err = new DirectUploadError({ code: 'timeout', messageKey: 'uploadErrorTimeout', retryable: true, detail: 'timeout of 30000ms' })
    expect(scanError(err)).toMatchObject({ code: 'upload', upload: { messageKey: 'uploadErrorTimeout', detail: 'timeout of 30000ms' } })
  })

  it('keeps the HTTP status when the answer has no message', () => {
    expect(scanError({ response: { status: 500, data: '<html>' } })).toMatchObject({ code: '', detail: 'HTTP 500', status: 500 })
  })

  it('keeps a network error message', () => {
    expect(scanError(new Error('Network Error')).detail).toBe('Network Error')
  })

  it('still reads the server code and detail', () => {
    expect(scanError({ response: { status: 503, data: { code: 'no_provider', detail: 'None.' } } }))
      .toMatchObject({ code: 'no_provider', detail: 'None.' })
  })
})
