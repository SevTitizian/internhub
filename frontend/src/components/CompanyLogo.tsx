import { useState } from 'react'

/** The company's favicon when its domain is known, else its initial. */
export default function CompanyLogo({ company, domain, size = 'md' }: { company: string; domain: string; size?: 'sm' | 'md' }) {
  const [failed, setFailed] = useState(false)
  const box = size === 'sm' ? 'size-5 text-[10px]' : 'size-7 text-xs'
  if (domain && !failed) {
    return (
      <img
        src={`https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=64`}
        alt=""
        loading="lazy"
        onError={() => setFailed(true)}
        // For unknown domains the service sends a generic 16px globe instead of an error.
        onLoad={(e) => e.currentTarget.naturalWidth < 32 && setFailed(true)}
        className={`${box} shrink-0 rounded-md border border-slate-200 bg-white object-contain p-0.5`}
      />
    )
  }
  return (
    <span aria-hidden="true" className={`flex ${box} shrink-0 items-center justify-center rounded-md bg-slate-200 font-semibold text-slate-600`}>
      {company.charAt(0).toUpperCase()}
    </span>
  )
}
