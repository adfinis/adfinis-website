type Props = {
  message?: string
}

export default function FormError({ message }: Props) {
  if (!message) return null

  return (
    <p
      className="text-error text-14 text-center"
      role="alert"
      data-testid="form-error"
    >
      {message}
    </p>
  )
}
