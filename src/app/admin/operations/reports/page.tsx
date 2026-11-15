'use client'

import React, { useEffect, useState, useTransition } from 'react'
import apiRequest from '@/lib/axios'
import { MessageStore } from '@/src/zustand/notification/Message'
import { AuthStore } from '@/zustand/user/AuthStore'
import CompanyStore from '@/src/zustand/app/Company'

interface ReportHistoryItem {
  _id: string
  companyId: string
  dateFrom?: string | null
  dateTo?: string | null
  duration: string
  tablesExported: number
  totalRecords: number
  breakdown: {
    productions: number
    consumptions: number
    mortalities: number
    services: number
  }
  recipients: string[]
  sentBy?: string
  status: 'success' | 'failed'
  createdAt: string
}

export default function OperationsReportsPage() {
  const { user } = AuthStore()
  const { setMessage } = MessageStore()
  const { companyForm, getCompany } = CompanyStore()
  const [, startTransition] = useTransition()

  // Recipient emails state - list of inputs
  const [emailInputs, setEmailInputs] = useState<string[]>([''])
  const [savingIndex, setSavingIndex] = useState<number | null>(null)

  // Duration filter
  const [dateFrom, setDateFrom] = useState<string>('')
  const [dateTo, setDateTo] = useState<string>('')

  // Reports history & last report
  const [history, setHistory] = useState<ReportHistoryItem[]>([])
  const [lastReport, setLastReport] = useState<ReportHistoryItem | null>(null)
  const [loadingHistory, setLoadingHistory] = useState<boolean>(true)
  const [sending, setSending] = useState<boolean>(false)
  const [downloading, setDownloading] = useState<boolean>(false)

  // Fetch report history from API
  const loadHistory = async () => {
    try {
      setLoadingHistory(true)
      const res = await apiRequest<any>('/operations/reports', {
        method: 'GET'
      })
      if (res?.data && res.data.data) {
        setHistory(res.data.data)
        if (res.data.data.length > 0) {
          setLastReport(res.data.data[0])
        } else {
          setLastReport(null)
        }
      }
    } catch (err: any) {
      console.error('Failed to load report history', err)
    } finally {
      setLoadingHistory(false)
    }
  }

  // Initial load
  useEffect(() => {
    startTransition(() => {
      getCompany('/company', setMessage)
      loadHistory()
    })
  }, [])

  // Sync company operationEmails into emailInputs
  useEffect(() => {
    if (companyForm && Array.isArray(companyForm.operationEmails)) {
      if (companyForm.operationEmails.length > 0) {
        setEmailInputs(companyForm.operationEmails)
      } else {
        setEmailInputs([''])
      }
    }
  }, [companyForm?.operationEmails])

  // Email Input Handlers
  const handleInputChange = (index: number, val: string) => {
    setEmailInputs((prev) => {
      const updated = [...prev]
      updated[index] = val
      return updated
    })
  }

  const handleAddInputRow = (index: number) => {
    setEmailInputs((prev) => {
      const updated = [...prev]
      updated.splice(index + 1, 0, '')
      return updated
    })
  }

  const handleSaveEmail = async (index: number) => {
    const emailToSave = (emailInputs[index] || '').trim().toLowerCase()
    if (!emailToSave) {
      setMessage('Please enter an email address before saving.', false)
      return
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
    if (!emailRegex.test(emailToSave)) {
      setMessage('Invalid email address format.', false)
      return
    }

    setSavingIndex(index)
    try {
      // Build unique valid email list
      const updatedInputs = [...emailInputs]
      updatedInputs[index] = emailToSave
      const validEmails = updatedInputs
        .map((e) => e.trim().toLowerCase())
        .filter((e) => emailRegex.test(e))
      const uniqueEmails = Array.from(new Set(validEmails))

      const formData = new FormData()
      formData.append('operationEmails', JSON.stringify(uniqueEmails))

      const res = await apiRequest('/company', {
        method: 'PATCH',
        body: formData,
        isMultipart: true,
        setMessage
      })

      if (res?.data) {
        setMessage(`Saved "${emailToSave}" successfully.`, true)
        setEmailInputs(uniqueEmails.length > 0 ? uniqueEmails : [''])
        await getCompany('/company', setMessage)
      }
    } catch (err: any) {
      setMessage(err?.response?.data?.message || 'Error saving email', false)
    } finally {
      setSavingIndex(null)
    }
  }

  const handleRemoveEmail = async (index: number) => {
    const emailToRemove = (emailInputs[index] || '').trim().toLowerCase()

    // If it's an unsaved empty field
    if (!emailToRemove) {
      if (emailInputs.length <= 1) {
        setEmailInputs([''])
        return
      }
      setEmailInputs((prev) => prev.filter((_, idx) => idx !== index))
      return
    }

    const remaining = emailInputs
      .filter((_, idx) => idx !== index)
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean)

    try {
      const formData = new FormData()
      formData.append('operationEmails', JSON.stringify(remaining))

      const res = await apiRequest('/company', {
        method: 'PATCH',
        body: formData,
        isMultipart: true,
        setMessage
      })

      if (res?.data) {
        setMessage(`Removed ${emailToRemove}`, true)
        setEmailInputs(remaining.length > 0 ? remaining : [''])
        await getCompany('/company', setMessage)
      }
    } catch (err: any) {
      setMessage(err?.response?.data?.message || 'Error removing email', false)
    }
  }

  // Trigger Send Report
  const handleSendReport = async () => {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
    const validEmails = emailInputs
      .map((e) => e.trim().toLowerCase())
      .filter((e) => emailRegex.test(e))

    if (validEmails.length === 0) {
      setMessage('Please enter and save at least one valid recipient email first.', false)
      return
    }

    setSending(true)
    try {
      const payload: any = {
        emails: validEmails,
        exportedBy: user?.username || 'Admin Staff'
      }
      if (dateFrom) payload.dateFrom = dateFrom
      if (dateTo) payload.dateTo = dateTo

      const res = await apiRequest<any>('/operations/send-report', {
        method: 'POST',
        body: payload,
        setMessage
      })

      if (res?.data) {
        setMessage(res.data.message || 'Operations report sent successfully!', true)
        await loadHistory()
      }
    } catch (err: any) {
      setMessage(err?.response?.data?.message || 'Failed to send operations report.', false)
    } finally {
      setSending(false)
    }
  }

  // Trigger Direct Excel Download
  const handleDownloadExcel = async () => {
    setDownloading(true)
    try {
      const query = new URLSearchParams({ download: 'true' })
      if (dateFrom) query.append('dateFrom', dateFrom)
      if (dateTo) query.append('dateTo', dateTo)

      const apiUrl =
        (process.env.NODE_ENV === 'production'
          ? process.env.NEXT_PUBLIC_PROD_API_URL
          : process.env.NEXT_PUBLIC_DEV_API_URL) || ''
      const token = AuthStore.getState().token

      const response = await fetch(`${apiUrl}/operations/send-report?${query.toString()}`, {
        headers: token ? { Authorization: `Bearer ${token.trim()}` } : {}
      })

      if (!response.ok) {
        throw new Error('Failed to download Excel file from server')
      }

      const blob = await response.blob()
      const blobUrl = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = blobUrl
      link.download = `operations_report_${new Date().toISOString().slice(0, 10)}.xlsx`
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
      URL.revokeObjectURL(blobUrl)

      setMessage('Excel workbook downloaded successfully.', true)
      await loadHistory()
    } catch (err: any) {
      setMessage(err?.message || 'Failed to download Excel workbook.', false)
    } finally {
      setDownloading(false)
    }
  }

  // Delete single report history entry
  const handleDeleteHistory = async (id: string) => {
    if (!confirm('Are you sure you want to delete this report record?')) return
    try {
      await apiRequest(`/operations/reports/${id}`, {
        method: 'DELETE',
        setMessage
      })
      setMessage('Report record deleted successfully', true)
      setHistory((prev) => prev.filter((item) => item._id !== id))
      if (lastReport?._id === id) {
        const remaining = history.filter((item) => item._id !== id)
        setLastReport(remaining.length > 0 ? remaining[0] : null)
      }
    } catch (err: any) {
      setMessage(err?.response?.data?.message || 'Error deleting report record', false)
    }
  }

  return (
    <div className="p-4 md:p-6 space-y-6 max-w-7xl mx-auto text-[var(--text-secondary)]">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-2 border-b border-[var(--border)] pb-4">
        <div>
          <h1 className="text-xl md:text-2xl font-bold tracking-tight text-[var(--text-title-color)]">
            Operations Reports & Exports
          </h1>
          <p className="text-xs md:text-sm text-[var(--text-primary)]">
            Export operations data (Productions, Consumptions, Mortality, Services) to Excel & dispatch via email.
          </p>
        </div>
      </div>

      {/* Top Row: Left Pane (Emails) & Right Pane (Export Settings) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Pane: Recipient Emails */}
        <div className="lg:col-span-6 card_body !rounded-xl border border-[var(--border)] p-5 flex flex-col justify-between shadow-sm">
          <div>
            <div className="flex items-center justify-between mb-3 border-b border-[var(--border)] pb-2">
              <label className="text-sm font-bold text-[var(--text-title-color)] flex items-center gap-2">
                <i className="bi bi-envelope-at text-[var(--customColor)]"></i>
                Recipient Emails
              </label>
              <span className="text-xs text-[var(--text-primary)] font-medium">
                {emailInputs.filter((e) => e.trim()).length} configured
              </span>
            </div>

            {/* List of Email Inputs */}
            <div className="space-y-2.5 max-h-[300px] overflow-y-auto pr-1">
              {emailInputs.map((email, index) => (
                <div key={index} className="flex items-center gap-2">
                  <input
                    type="email"
                    value={email}
                    placeholder="e.g. manager@farm.com"
                    onChange={(e) => handleInputChange(index, e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault()
                        handleSaveEmail(index)
                      }
                    }}
                    className="form-input !mb-0 flex-1 text-sm bg-[var(--secondary)] text-[var(--text-secondary)] border border-[var(--border)] focus:border-[var(--customColor)]"
                  />

                  {/* Save Button (Checkmark) */}
                  <button
                    type="button"
                    onClick={() => handleSaveEmail(index)}
                    disabled={savingIndex === index}
                    title="Save this email"
                    className="w-9 h-9 flex items-center justify-center bg-[var(--success)] hover:opacity-90 text-white rounded-[5px] transition-all shadow-sm disabled:opacity-50 flex-shrink-0 cursor-pointer"
                  >
                    {savingIndex === index ? (
                      <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></span>
                    ) : (
                      <i className="bi bi-check-lg text-lg"></i>
                    )}
                  </button>

                  {/* Add Input Row Button (Plus) */}
                  <button
                    type="button"
                    onClick={() => handleAddInputRow(index)}
                    title="Add another email input"
                    className="w-9 h-9 flex items-center justify-center border border-[var(--customColor)] text-[var(--customColor)] hover:bg-[var(--customColor)]/10 rounded-[5px] transition-all shadow-sm flex-shrink-0 cursor-pointer"
                  >
                    <i className="bi bi-plus-lg text-base"></i>
                  </button>

                  {/* Delete Button (Trash) */}
                  <button
                    type="button"
                    onClick={() => handleRemoveEmail(index)}
                    title="Remove email"
                    className="w-9 h-9 flex items-center justify-center border border-[var(--customRedColor)] text-[var(--customRedColor)] hover:bg-[var(--customRedColor)]/10 rounded-[5px] transition-all shadow-sm flex-shrink-0 cursor-pointer"
                  >
                    <i className="bi bi-trash text-base"></i>
                  </button>
                </div>
              ))}

              {emailInputs.length === 0 && (
                <div className="text-center py-6 border border-dashed border-[var(--border)] rounded-[5px]">
                  <button
                    type="button"
                    onClick={() => setEmailInputs([''])}
                    className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-semibold text-[var(--customColor)] border border-[var(--customColor)] rounded-[5px] hover:bg-[var(--customColor)]/10 cursor-pointer"
                  >
                    <i className="bi bi-plus-lg"></i> Add Recipient Email
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Right Pane: Duration & Export Controls */}
        <div className="lg:col-span-6 card_body !rounded-xl border border-[var(--border)] p-5 flex flex-col justify-between shadow-sm">
          <div>
            <div className="flex items-center justify-between mb-3 border-b border-[var(--border)] pb-2">
              <label className="text-sm font-bold text-[var(--text-title-color)] flex items-center gap-2">
                <i className="bi bi-calendar-range text-[var(--customColor)]"></i>
                Export Duration
              </label>
              <span className="text-xs text-[var(--text-primary)]">
                {dateFrom || dateTo ? 'Custom range' : 'Auto: Since last export → Present'}
              </span>
            </div>

            {/* Date Inputs */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4">
              <div>
                <label className="text-xs font-semibold text-[var(--text-primary)] block mb-1">
                  From Date
                </label>
                <input
                  type="date"
                  value={dateFrom}
                  onChange={(e) => setDateFrom(e.target.value)}
                  className="form-input !mb-0 text-sm bg-[var(--secondary)] text-[var(--text-secondary)] border border-[var(--border)] focus:border-[var(--customColor)]"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-[var(--text-primary)] block mb-1">
                  To Date
                </label>
                <input
                  type="date"
                  value={dateTo}
                  onChange={(e) => setDateTo(e.target.value)}
                  className="form-input !mb-0 text-sm bg-[var(--secondary)] text-[var(--text-secondary)] border border-[var(--border)] focus:border-[var(--customColor)]"
                />
              </div>
            </div>

            {(dateFrom || dateTo) && (
              <div className="flex justify-end mb-3">
                <button
                  type="button"
                  onClick={() => {
                    setDateFrom('')
                    setDateTo('')
                  }}
                  className="text-xs text-[var(--customRedColor)] hover:underline flex items-center gap-1 font-medium cursor-pointer"
                >
                  <i className="bi bi-x-circle"></i> Clear custom duration (Revert to auto)
                </button>
              </div>
            )}
          </div>

          {/* Action Buttons */}
          <div className="flex flex-col sm:flex-row gap-3 pt-3 border-t border-[var(--border)]">
            <button
              type="button"
              onClick={handleSendReport}
              disabled={sending}
              className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-[var(--customColor)] hover:bg-[var(--customDarkColor)] text-white rounded-[5px] text-sm font-semibold transition-all shadow-sm disabled:opacity-50 cursor-pointer"
            >
              {sending ? (
                <>
                  <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></span>
                  Exporting & Sending...
                </>
              ) : (
                <>
                  <i className="bi bi-send-fill"></i>
                  Export & Email Excel Workbook
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleDownloadExcel}
              disabled={downloading}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 border border-[var(--success)] text-[var(--success)] hover:bg-[var(--success)]/10 rounded-[5px] text-sm font-semibold transition-all shadow-sm disabled:opacity-50 cursor-pointer"
            >
              {downloading ? (
                <>
                  <span className="w-4 h-4 border-2 border-[var(--success)] border-t-transparent rounded-full animate-spin"></span>
                  Generating...
                </>
              ) : (
                <>
                  <i className="bi bi-file-earmark-spreadsheet"></i>
                  Download Excel
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Middle Section: Last Report Export Summary */}
      <div className="card_body !rounded-xl border border-[var(--border)] p-5 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-[var(--border)] mb-4 gap-2">
          <h2 className="text-base font-bold text-[var(--text-title-color)] flex items-center gap-2">
            <i className="bi bi-clock-history text-[var(--customColor)]"></i>
            Last Report Overview
          </h2>
          {lastReport && (
            <span className="text-xs text-[var(--text-primary)]">
              Exported: {new Date(lastReport.createdAt).toLocaleString()}
            </span>
          )}
        </div>

        {lastReport ? (
          <div className="space-y-4">
            {/* Summary Badges */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="bg-[var(--secondary)] p-3 rounded-lg border border-[var(--border)]">
                <span className="text-xs text-[var(--text-primary)] font-medium block">Total Records</span>
                <span className="text-xl font-extrabold text-[var(--customColor)]">
                  {lastReport.totalRecords.toLocaleString()}
                </span>
              </div>
              <div className="bg-[var(--secondary)] p-3 rounded-lg border border-[var(--border)]">
                <span className="text-xs text-[var(--text-primary)] font-medium block">Collections Exported</span>
                <span className="text-xl font-extrabold text-[var(--success)]">
                  {lastReport.tablesExported} Tables
                </span>
              </div>
              <div className="bg-[var(--secondary)] p-3 rounded-lg border border-[var(--border)]">
                <span className="text-xs text-[var(--text-primary)] font-medium block">Duration Covered</span>
                <span className="text-sm font-bold text-[var(--text-title-color)] line-clamp-2">
                  {lastReport.duration}
                </span>
              </div>
              <div className="bg-[var(--secondary)] p-3 rounded-lg border border-[var(--border)]">
                <span className="text-xs text-[var(--text-primary)] font-medium block">Dispatched To</span>
                <span className="text-sm font-bold text-[var(--text-title-color)]">
                  {lastReport.recipients?.length || 0} Recipient(s)
                </span>
              </div>
            </div>

            {/* Breakdown Pills */}
            <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
              <span className="font-semibold text-[var(--text-primary)] mr-1">Collections Breakdown:</span>
              <span className="px-2.5 py-1 rounded bg-[var(--secondary)] text-[var(--text-title-color)] border border-[var(--border)] font-medium">
                Productions: {lastReport.breakdown?.productions ?? 0}
              </span>
              <span className="px-2.5 py-1 rounded bg-[var(--secondary)] text-[var(--text-title-color)] border border-[var(--border)] font-medium">
                Consumptions: {lastReport.breakdown?.consumptions ?? 0}
              </span>
              <span className="px-2.5 py-1 rounded bg-[var(--secondary)] text-[var(--text-title-color)] border border-[var(--border)] font-medium">
                Mortality: {lastReport.breakdown?.mortalities ?? 0}
              </span>
              <span className="px-2.5 py-1 rounded bg-[var(--secondary)] text-[var(--text-title-color)] border border-[var(--border)] font-medium">
                Services: {lastReport.breakdown?.services ?? 0}
              </span>
            </div>
          </div>
        ) : (
          <div className="text-center py-6 text-[var(--text-primary)] opacity-70">
            {loadingHistory ? (
              <span className="inline-block w-5 h-5 border-2 border-[var(--customColor)] border-t-transparent rounded-full animate-spin"></span>
            ) : (
              <p className="text-sm">No operations reports have been exported yet.</p>
            )}
          </div>
        )}
      </div>

      {/* Bottom Section: Report History Table */}
      <div className="card_body !rounded-xl border border-[var(--border)] p-5 shadow-sm">
        <div className="flex items-center justify-between pb-3 border-b border-[var(--border)] mb-4">
          <h2 className="text-base font-bold text-[var(--text-title-color)] flex items-center gap-2">
            <i className="bi bi-list-check text-[var(--customColor)]"></i>
            Export History Log
          </h2>
          <span className="text-xs text-[var(--text-primary)] font-medium">{history.length} records</span>
        </div>

        <div className="overflow-x-auto rounded-[6px] border border-[var(--border)]">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-[var(--secondary)] border-b border-[var(--border)]">
                <th className="py-3 px-3 font-bold text-[var(--text-title-color)] whitespace-nowrap">Date & Time</th>
                <th className="py-3 px-3 font-bold text-[var(--text-title-color)]">Duration Covered</th>
                <th className="py-3 px-3 font-bold text-[var(--text-title-color)] whitespace-nowrap">Tables</th>
                <th className="py-3 px-3 font-bold text-[var(--text-title-color)] whitespace-nowrap">Total Records</th>
                <th className="py-3 px-3 font-bold text-[var(--text-title-color)] whitespace-nowrap">Breakdown (P / C / M / S)</th>
                <th className="py-3 px-3 font-bold text-[var(--text-title-color)]">Recipients</th>
                <th className="py-3 px-3 font-bold text-[var(--text-title-color)] whitespace-nowrap">Sent By</th>
                <th className="py-3 px-3 font-bold text-[var(--text-title-color)] text-right whitespace-nowrap">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {history.length > 0 ? (
                history.map((item, index) => (
                  <tr
                    key={item._id}
                    className={`transition-colors hover:bg-[var(--secondary)]/80 ${
                      index % 2 === 1 ? 'bg-[var(--secondary)]/40' : 'bg-[var(--white)]'
                    }`}
                  >
                    <td className="py-3 px-3 whitespace-nowrap font-medium text-[var(--text-secondary)]">
                      {new Date(item.createdAt).toLocaleString()}
                    </td>
                    <td className="py-3 px-3 max-w-xs truncate" title={item.duration}>
                      <span className="font-semibold text-[var(--customColor)]">{item.duration}</span>
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <span className="px-2 py-0.5 rounded bg-[var(--secondary)] text-[var(--text-secondary)] border border-[var(--border)] font-semibold text-xs">
                        {item.tablesExported} tables
                      </span>
                    </td>
                    <td className="py-3 px-3 font-bold text-[var(--text-title-color)] whitespace-nowrap">
                      {item.totalRecords.toLocaleString()}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap text-[var(--text-primary)] font-mono">
                      {item.breakdown?.productions ?? 0} / {item.breakdown?.consumptions ?? 0} /{' '}
                      {item.breakdown?.mortalities ?? 0} / {item.breakdown?.services ?? 0}
                    </td>
                    <td className="py-3 px-3 max-w-xs truncate text-[var(--text-primary)]" title={item.recipients?.join(', ')}>
                      {item.recipients?.join(', ') || '-'}
                    </td>
                    <td className="py-3 px-3 text-[var(--text-secondary)] whitespace-nowrap">{item.sentBy || 'Admin'}</td>
                    <td className="py-3 px-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleDeleteHistory(item._id)}
                        className="text-[var(--customRedColor)] hover:opacity-80 p-1 rounded transition-opacity cursor-pointer"
                        title="Delete this record"
                      >
                        <i className="bi bi-trash text-base"></i>
                      </button>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={8} className="text-center py-10 text-[var(--text-primary)] bg-[var(--white)] opacity-70">
                    {loadingHistory ? (
                      <span className="inline-block w-5 h-5 border-2 border-[var(--customColor)] border-t-transparent rounded-full animate-spin"></span>
                    ) : (
                      'No export records found.'
                    )}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
