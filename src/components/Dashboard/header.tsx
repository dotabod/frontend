const Header = ({ title, subtitle }: { title: React.ReactNode; subtitle?: React.ReactNode }) => (
  <header className='space-y-1.5'>
    <h1 className='text-2xl font-semibold tracking-tight text-gray-100'>{title}</h1>
    {subtitle !== undefined && subtitle !== null ? (
      <div className='max-w-2xl text-sm leading-6 text-gray-300'>{subtitle}</div>
    ) : null}
  </header>
)

export default Header
