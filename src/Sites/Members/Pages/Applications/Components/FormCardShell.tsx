type FormCardShellProps = {
  id?: string;
  children: React.ReactNode;
  accent?: boolean;
};

export default function FormCardShell({ id, children, accent = false }: FormCardShellProps) {
  return (
    <section id={id} className="obs-panel scroll-mt-24 overflow-hidden">
      {accent ? <div className="h-2 bg-gradient-to-r from-[#19B5CA] to-[#0e8fa0]" /> : null}
      <div className="flex flex-col gap-4 p-5 sm:p-6">{children}</div>
    </section>
  );
}
