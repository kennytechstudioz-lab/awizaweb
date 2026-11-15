'use client'
import Image from 'next/image'
import { useState, useEffect } from 'react'
import { useParams, usePathname } from 'next/navigation'
import { MessageStore } from '@/src/zustand/notification/Message'
import LinkedPagination from '@/components/Admin/LinkedPagination'
import {
    formatDateToDDMMYY,
    formatTimeTo12Hour,
} from '@/lib/helpers'
import StatDuration from '@/components/Admin/StatDuration'
import OperationOverlay from '../PopUps/OperationOverlay'
import OperationStore from '@/src/zustand/Operation'
import apiRequest from '@/lib/axios'

const OperationsTable: React.FC = () => {
    const [page_size] = useState(20)
    const [sort] = useState('-createdAt')
    const [sendingReport, setSendingReport] = useState(false)
    const { setMessage } = MessageStore()
    const {
        loading,
        count,
        operations,
        isAllChecked,
        showOperationForm,
        setShowOperationForm,
        getOperations,
        toggleAllSelected,
        setCurrentFilter,
    } = OperationStore()
    const pathname = usePathname()
    const { page, username } = useParams()
    const defaultFrom = () => {
        const d = new Date()
        d.setHours(0, 0, 0, 0)
        return d
    }

    const defaultTo = () => {
        const d = new Date()
        d.setHours(23, 59, 59, 999)
        return d
    }
    const [fromDate, setFromDate] = useState<Date>(defaultFrom)
    const [toDate, setToDate] = useState<Date>(defaultTo)

    useEffect(() => {
        if (fromDate && toDate) {
            const dateParams = `dateFrom=${fromDate}&dateTo=${toDate}`
            const params = `&${dateParams}&page_size=${page_size}&page=${page ? page : 1}&ordering=${sort}`
            setCurrentFilter(dateParams)
            getOperations(`/operations?${params}`, setMessage)
        }
    }, [page, pathname, username, toDate, fromDate])

    const handleSendOperationsReport = async () => {
        try {
            setSendingReport(true)
            const dateParams = fromDate && toDate ? {
                dateFrom: fromDate.toISOString(),
                dateTo: toDate.toISOString()
            } : {}
            const response = await apiRequest('/operations/send-report', {
                method: 'POST',
                body: dateParams,
                setMessage,
            })
            if (response?.data && (response.data as any).message) {
                setMessage((response.data as any).message, true)
            }
        } catch (error: any) {
            setMessage(error?.response?.data?.message || 'Failed to email operations report', false)
        } finally {
            setSendingReport(false)
        }
    }

    return (
        <>
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <StatDuration
                    title={`Daily Operation Record`}
                    fromDate={fromDate}
                    toDate={toDate}
                    setFromDate={setFromDate}
                    setToDate={setToDate}
                />
                <button
                    type="button"
                    disabled={sendingReport}
                    onClick={handleSendOperationsReport}
                    className="tableActions !w-auto !px-4 !h-[42px] flex items-center gap-2 bg-green-600 hover:bg-green-700 text-white font-semibold rounded-full shadow-md transition-all active:scale-95 cursor-pointer text-sm"
                    title="Export all operations tables (Productions, Consumptions, Mortality, Services) to Excel and email to configured recipients"
                >
                    {sendingReport ? (
                        <>
                            <i className="bi bi-opencollective loading"></i>
                            <span>Sending...</span>
                        </>
                    ) : (
                        <>
                            <i className="bi bi-file-earmark-excel text-lg"></i>
                            <i className="bi bi-send"></i>
                            <span>Email Operations Excel</span>
                        </>
                    )}
                </button>
            </div>

            <div className="overflow-auto mb-5">
                {operations.length > 0 ? (
                    <table>
                        <thead>
                            <tr className="bg-[var(--primary)] p-2">
                                <th>S/N</th>
                                <th>Operation</th>
                                <th>Livestock</th>
                                <th>Age</th>
                                <th>Number</th>
                                <th>Weight</th>
                                <th>Medication</th>
                                <th>Quantity</th>
                                <th>Time</th>
                            </tr>
                        </thead>

                        <tbody>
                            {operations.map((item, index) => (
                                <tr
                                    key={index}
                                    className={` ${index % 2 === 1 ? 'bg-[var(--primary)]' : ''}`}
                                >
                                    <td className="relative">
                                        <div className="flex items-center">
                                            {(page ? Number(page) - 1 : 1 - 1) * page_size +
                                                index +
                                                1}

                                        </div>
                                    </td>
                                    <td>{item.operation}</td>
                                    <td>
                                        {item.livestock}
                                    </td>
                                    <td>{item.livestockAge}</td>
                                    <td>{item.livestockNumber}</td>
                                    <td>{item.weight}</td>
                                    <td>
                                        {item.medication}
                                    </td>
                                    <td>
                                        {(Number(item.quantity) || 0) + (item.productionData?.reduce((acc, curr) => acc + Number(curr.units || 0), 0) || 0)} {item.unitName && <span className="opacity-60">({item.unitName})</span>}
                                    </td>
                                    <td>
                                        {formatTimeTo12Hour(item.createdAt)} <br />
                                        {formatDateToDDMMYY(item.createdAt)}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                ) : (
                    <div className="relative flex justify-center">
                        <div className="not_found_text">No Operation Record Found</div>
                        <Image
                            className="max-w-[300px]"
                            alt={`no record`}
                            src="/images/not-found.png"
                            width={0}
                            sizes="100vw"
                            height={0}
                            style={{ width: '100%', height: 'auto' }}
                        />
                    </div>
                )}
            </div>

            {loading && (
                <div className="flex w-full justify-center py-5">
                    <i className="bi bi-opencollective loading"></i>
                </div>
            )}
            <div className="card_body sharp mb-3">
                <div className="flex flex-wrap items-center">
                    <div className="grid mr-auto grid-cols-4 gap-2 w-[160px]">
                        <div onClick={toggleAllSelected} className="tableActions">
                            <i
                                className={`bi bi-check2-all ${isAllChecked ? 'text-[var(--custom)]' : ''
                                    }`}
                            ></i>
                        </div>
                        <div
                            onClick={() => setShowOperationForm(!showOperationForm)}
                            className="tableActions"
                        >
                            <i className="bi bi-plus-circle"></i>
                        </div>
                    </div>
                </div>
            </div>
            <div className="card_body sharp">
                <LinkedPagination
                    url="/admin/operations"
                    count={count}
                    page_size={20}
                />
            </div>
            {showOperationForm && <OperationOverlay />}
        </>
    )
}

export default OperationsTable
