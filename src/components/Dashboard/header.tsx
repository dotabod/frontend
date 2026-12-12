const Header = ({ title, subtitle }: { title: React.ReactNode; subtitle?: React.ReactNode }) => (
  <header className='flex flex-col gap-1.5'>
    <h1 className='m-0! text-2xl leading-tight font-bold! tracking-[-0.04em] text-gray-100 sm:text-3xl'>
      {title}
    </h1>
    {subtitle !== undefined && subtitle !== null ? (
      <div className='max-w-2xl text-sm leading-6 text-gray-300'>{subtitle}</div>
    ) : null}
  </header>
)

export default Header
