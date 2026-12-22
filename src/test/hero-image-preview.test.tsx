import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fireEvent, waitFor } from '@testing-library/react'
import { renderWithIntl } from '@/test/test-utils'
import { HeroImagePreview } from '@/components/admin/HeroImagePreview'
import { checkHeroImage, HERO_FRAMES } from '@/lib/hero-image-guide'
import { normalizePlatformHomepageHero } from '@/lib/platform-homepage-store'
import { resolveHeroBackgroundImages } from '@/lib/hero-background'

const uploadFile = vi.fn()
vi.mock('@/services/upload.service', () => ({
  uploadService: { uploadFile: (...args: unknown[]) => uploadFile(...args) },
}))

const image = { id: 'a', src: 'https://cdn.example/wide.jpg', order: 0, enabled: true }

function load(img: HTMLImageElement, width: number, height: number) {
  Object.defineProperty(img, 'naturalWidth', { configurable: true, value: width })
  Object.defineProperty(img, 'naturalHeight', { configurable: true, value: height })
  fireEvent.load(img)
}

describe('checkHeroImage', () => {
  it('passes the sizes the guide asks for', () => {
    for (const frame of ['mobile', 'desktop'] as const) {
      const { recommended, needed } = HERO_FRAMES[frame]
      expect(checkHeroImage(recommended.width, recommended.height, frame)?.quality).toBe('good')
      expect(checkHeroImage(needed.width, needed.height, frame)).toEqual({
        quality: 'good', hiddenPercent: 0, hiddenSide: null,
      })
    }
  })

  it('flags a small landscape picture on a phone as blurry and mostly cut off', () => {
    const check = checkHeroImage(1200, 675, 'mobile')
    expect(check?.quality).toBe('poor')
    expect(check?.hiddenSide).toBe('sides')
    expect(check?.hiddenPercent).toBe(74)
  })

  it('ignores a picture with no size', () => {
    expect(checkHeroImage(0, 0, 'mobile')).toBeNull()
  })
})

describe('HeroImagePreview', () => {
  beforeEach(() => uploadFile.mockReset())

  it('shows the size, the blur warning and the hidden share', () => {
    const view = renderWithIntl(<HeroImagePreview image={image} purpose="website_media" onChange={() => {}} />)
    const phone = view.getByTestId('hero-preview-mobile')
    load(phone.querySelector('img')!, 1200, 675)
    expect(phone).toHaveTextContent('1200 wide, 675 high')
    expect(phone).toHaveTextContent('Will look blurry')
    expect(phone).toHaveTextContent('74% of the picture is cut off at the sides')
  })

  it('uses the phone picture only in the phone preview', () => {
    const view = renderWithIntl(
      <HeroImagePreview image={{ ...image, mobileSrc: 'https://cdn.example/tall.jpg' }} purpose="website_media" onChange={() => {}} />,
    )
    expect(view.getByTestId('hero-preview-mobile').querySelector('img')).toHaveAttribute('src', 'https://cdn.example/tall.jpg')
    expect(view.getByTestId('hero-preview-desktop').querySelector('img')).toHaveAttribute('src', image.src)
  })

  it('uploads a phone picture', async () => {
    uploadFile.mockResolvedValue({ assetId: 'asset-1', url: 'https://cdn.example/tall.webp' })
    const onChange = vi.fn()
    const view = renderWithIntl(<HeroImagePreview image={image} purpose="website_media" onChange={onChange} />)
    const file = new File([new Uint8Array(16)], 'tall.jpg', { type: 'image/jpeg' })
    fireEvent.change(view.getByTestId('hero-mobile-input'), { target: { files: [file] } })
    await waitFor(() =>
      expect(onChange).toHaveBeenCalledWith({ mobileSrc: 'https://cdn.example/tall.webp', mobileAssetId: 'asset-1' }),
    )
  })
})

describe('phone picture storage', () => {
  it('survives the BFF and the public renderer', () => {
    const hero = normalizePlatformHomepageHero({
      backgroundImages: [{ ...image, mobileSrc: ' https://cdn.example/tall.jpg ', mobileAssetId: 'x' }],
    })
    expect(hero.backgroundImages[0]).toMatchObject({ mobileSrc: 'https://cdn.example/tall.jpg', mobileAssetId: 'x' })
    expect(resolveHeroBackgroundImages(hero)[0].mobileSrc).toBe('https://cdn.example/tall.jpg')
  })
})
