export default function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return <p className="m-0 text-sm text-red-500">{message}</p>;
}
