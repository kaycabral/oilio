import Image from 'next/image'

export function LoginPhoto() {
  return (
    <Image
      src="/login/finances.webp"
      alt=""
      fill
      priority
      sizes="(min-width: 1280px) 40vw, 36rem"
      className="object-cover"
    />
  )
}
