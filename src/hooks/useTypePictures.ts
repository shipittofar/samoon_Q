import { useQuery } from '@tanstack/react-query'
import { typePicturesService, type TypePictures } from '@/services/type-pictures.service'

export const TYPE_PICTURES_KEY = ['type-pictures'] as const

/** Placeholder picture per business type (set by superusers); {} until loaded or when none are set. */
export function useTypePictures(): TypePictures {
  const { data } = useQuery({
    queryKey: TYPE_PICTURES_KEY,
    queryFn: () => typePicturesService.all(),
    staleTime: 60 * 60 * 1000,
    retry: false,
  })
  return data ?? {}
}
