'use client'
import { useEffect, useState } from 'react'
import { useParams } from 'next/navigation'
import Image from 'next/image'
import { AlartStore, MessageStore } from '@/src/zustand/notification/Message'
import LinkedPagination from '@/components/Admin/LinkedPagination'
import PenStore, { Pen } from '@/src/zustand/Pen'
import PenForm from '@/components/Admin/PopUps/PenForm'
import TransferLivestockForm from '@/components/Admin/PopUps/TransferLivestockForm'
import ProductStore, { Product } from '@/src/zustand/Product'
import { AuthStore } from '@/src/zustand/user/AuthStore'
import { formatDateToDDMMYY } from '@/lib/helpers'
import apiRequest from '@/lib/axios'

interface EditPenQtyTarget {
    pen: Pen
    product: Product
    currentUnits: number
}

const PensPage: React.FC = () => {
    const {
        getPens,
        deletePen,
        pens,
        loading,
        count,
        isForm,
        resetForm,
    } = PenStore()
    const { setMessage } = MessageStore()
    const { setAlert } = AlartStore()
    const { user } = AuthStore()
    const { page } = useParams()
    const page_size = 20
    const sort = '-createdAt'

    const { products, buyingProducts, getProducts } = ProductStore()
    const [selectedTransferPen, setSelectedTransferPen] = useState<Pen | null>(null)
    const [editTarget, setEditTarget] = useState<EditPenQtyTarget | null>(null)
    const [editCrates, setEditCrates] = useState<string>('')
    const [editPieces, setEditPieces] = useState<string>('')
    const [editReason, setEditReason] = useState<string>('')
    const [savingQty, setSavingQty] = useState<boolean>(false)

    const allProducts = products.length > 0 ? products : buyingProducts

    const isLeader = (() => {
        const combined = `${user?.staffPositions || ''},${user?.roles || ''}`.toLowerCase()
        return combined.includes('ceo') || combined.includes('director')
    })()

    useEffect(() => {
        const params = `?page_size=${page_size}&page=${page ? page : 1}&ordering=${sort}`
        getPens(`/pens${params}`, setMessage)
    }, [page, getPens, setMessage])

    useEffect(() => {
        getProducts('/products?page_size=1000', setMessage)
    }, [getProducts, setMessage])

    const startDelete = (id: string) => {
        setAlert(
            'Warning',
            'Are you sure you want to delete this Pen?',
            true,
            () => deletePen(`/pens/${id}`, setMessage)
        )
    }

    const startEdit = (pen: Pen) => {
        PenStore.setState({ penForm: pen, isForm: true })
    }

    const openCreateForm = () => {
        resetForm()
        PenStore.setState({ isForm: true })
    }

    const openEditPenQuantity = (pen: Pen, product: Product, currentUnits: number) => {
        if (!isLeader) {
            setMessage('Access Denied: Only CEO or Director can edit pen quantities.', false)
            return
        }
        const safeUnits = Math.max(0, Math.round(Number(currentUnits) || 0))
        const uPP = Number(product.unitPerPurchase) || 1
        if (uPP > 1) {
            setEditCrates(String(Math.floor(safeUnits / uPP)))
            setEditPieces(String(safeUnits % uPP))
        } else {
            setEditCrates(String(safeUnits))
            setEditPieces('')
        }
        setEditReason('')
        setEditTarget({ pen, product, currentUnits: safeUnits })
    }

    const computeEditedTotalUnits = (): number => {
        if (!editTarget) return 0
        const uPP = Number(editTarget.product.unitPerPurchase) || 1
        const cratesVal = parseInt(editCrates || '0', 10) || 0
        const piecesVal = uPP > 1 ? (parseInt(editPieces || '0', 10) || 0) : 0
        return Math.max(0, uPP > 1 ? cratesVal * uPP + piecesVal : cratesVal)
    }

    const handleSavePenQuantity = () => {
        if (!editTarget) return
        const uPP = Number(editTarget.product.unitPerPurchase) || 1
        const nextUnits = computeEditedTotalUnits()
        const oldLabel =
            uPP > 1
                ? `${Math.floor(editTarget.currentUnits / uPP).toLocaleString()} crates ${editTarget.currentUnits % uPP} pieces`
                : `${editTarget.currentUnits.toLocaleString()} units`
        const newLabel =
            uPP > 1
                ? `${Math.floor(nextUnits / uPP).toLocaleString()} crates ${nextUnits % uPP} pieces`
                : `${nextUnits.toLocaleString()} units`

        setAlert(
            'Confirm Emergency Correction',
            `Update ${editTarget.product.name} in ${editTarget.pen.name} from ${oldLabel} to ${newLabel}?`,
            true,
            async () => {
                setSavingQty(true)
                try {
                    const res = await apiRequest<any>(`/products/${editTarget.product._id}/pen-quantity`, {
                        method: 'PATCH',
                        body: {
                            penId: editTarget.pen._id,
                            penName: editTarget.pen.name,
                            newUnits: nextUnits,
                            reason: editReason.trim(),
                        },
                        setMessage,
                    })

                    if (res?.data?.updatedProducts) {
                        const updated: Product[] = res.data.updatedProducts
                        ProductStore.setState((state) => {
                            const patch = (list: Product[]) =>
                                list.map((p) => {
                                    const match = updated.find((u) => u._id === p._id)
                                    return match ? { ...p, ...match } : p
                                })
                            return {
                                products: patch(state.products),
                                buyingProducts: patch(state.buyingProducts),
                                livestockProducts: patch(state.livestockProducts),
                            }
                        })
                    }

                    await getProducts('/products?page_size=1000', setMessage)
                    setEditTarget(null)
                } catch (err: any) {
                    setMessage(err?.response?.data?.message || 'Failed to update pen quantity.', false)
                } finally {
                    setSavingQty(false)
                }
            }
        )
    }

    return (
        <>
            <div className="card_body sharp mb-5 flex justify-between items-center bg-[var(--secondary)]">
                <div className="text-xl font-bold">Pen Houses & Production Columns</div>
                <button
                    onClick={openCreateForm}
                    className="custom_btn flex items-center"
                >
                    <i className="bi bi-plus-circle mr-2"></i> Add Pen House
                </button>
            </div>

            <div className="overflow-auto mb-5">
                {pens.length > 0 ? (
                    <table className="min-w-full">
                        <thead>
                            <tr className="bg-[var(--primary)] p-2">
                                <th>S/N</th>
                                <th>Pen Name</th>
                                <th>Production Columns</th>
                                <th>Livestock</th>
                                <th>Eggs Available</th>
                                <th>Date Created</th>
                                <th>Actions</th>
                            </tr>
                        </thead>
                        <tbody>
                            {pens.map((item, index) => (
                                <tr
                                    key={item._id}
                                    className={`${index % 2 === 1 ? 'bg-[var(--primary)]' : ''}`}
                                >
                                    <td>
                                        {(page ? Number(page) - 1 : 0) * page_size + index + 1}
                                    </td>
                                    <td className="font-bold text-[var(--customColor)]">{item.name}</td>
                                    <td>
                                        <div className="flex flex-wrap gap-1">
                                            {item.columns?.map((col, cIdx) => (
                                                <span key={cIdx} className="bg-[var(--secondary)] px-2 py-0.5 rounded text-xs border border-[var(--border)]">
                                                    {col.name}
                                                </span>
                                            )) || <span className="opacity-50 italic text-xs">No columns</span>}
                                        </div>
                                    </td>
                                    <td>
                                        <div className="flex flex-col gap-1">
                                            {allProducts.filter(p => p.type === 'Livestock' && p.penDistributions?.some(d => d.penId === item._id)).length > 0 ? (
                                                allProducts.filter(p => p.type === 'Livestock' && p.penDistributions?.some(d => d.penId === item._id)).map(p => {
                                                    const dist = p.penDistributions?.find(d => d.penId === item._id)
                                                    return (
                                                        <div
                                                            key={p._id}
                                                            onClick={() => openEditPenQuantity(item, p, dist?.units || 0)}
                                                            title={isLeader ? 'Click to edit quantity (CEO/Director)' : 'Restricted: CEO/Director Only'}
                                                            className={`text-xs font-semibold bg-[var(--secondary)] border border-[var(--border)] px-2 py-1 rounded w-fit transition-colors ${
                                                                isLeader
                                                                    ? 'cursor-pointer hover:border-[var(--customColor)]'
                                                                    : 'cursor-default'
                                                            }`}
                                                        >
                                                            {p.name}: <span className="text-[var(--customColor)]">{dist?.units} units</span>
                                                            {isLeader && <i className="bi bi-pencil-square ml-1.5 opacity-60 text-[10px]"></i>}
                                                        </div>
                                                    )
                                                })
                                            ) : (
                                                <span className="opacity-50 italic text-xs">No livestock</span>
                                            )}
                                        </div>
                                    </td>
                                    <td>
                                        <div className="flex flex-col gap-1">
                                            {(() => {
                                                const eggProductsInPen = allProducts.filter(
                                                    p =>
                                                        (p.name?.toLowerCase().includes('egg') ||
                                                            p.purchaseUnit?.toLowerCase().includes('crate')) &&
                                                        p.penDistributions?.some(
                                                            d =>
                                                                (d.penId === item._id || d.penName === item.name) &&
                                                                Number(d.units) > 0
                                                        )
                                                )
                                                if (eggProductsInPen.length === 0) {
                                                    return <span className="opacity-50 italic text-xs">No eggs</span>
                                                }
                                                return eggProductsInPen.map(p => {
                                                    const dist = p.penDistributions?.find(
                                                        d => d.penId === item._id || d.penName === item.name
                                                    )
                                                    const safeUnits = Math.max(0, Math.round(Number(dist?.units) || 0))
                                                    const uPP = Number(p.unitPerPurchase) || 30
                                                    const crates = Math.floor(safeUnits / uPP)
                                                    const pieces = safeUnits % uPP
                                                    return (
                                                        <div
                                                            key={p._id}
                                                            onClick={() => openEditPenQuantity(item, p, safeUnits)}
                                                            title={isLeader ? 'Click to edit quantity (CEO/Director)' : 'Restricted: CEO/Director Only'}
                                                            className={`text-xs font-semibold bg-[var(--secondary)] border border-[var(--border)] px-2 py-1 rounded w-fit whitespace-nowrap flex flex-col transition-colors ${
                                                                isLeader
                                                                    ? 'cursor-pointer hover:border-[var(--customColor)]'
                                                                    : 'cursor-default'
                                                            }`}
                                                        >
                                                            <span className="flex items-center justify-between gap-1.5">
                                                                <span>{p.name}:</span>
                                                                {isLeader && <i className="bi bi-pencil-square opacity-60 text-[10px]"></i>}
                                                            </span>
                                                            <span className="text-[var(--success)]">
                                                                {crates.toLocaleString()} {crates === 1 ? 'crate' : 'crates'}{' '}
                                                                {pieces} {pieces === 1 ? 'piece' : 'pieces'}
                                                            </span>
                                                        </div>
                                                    )
                                                })
                                            })()}
                                        </div>
                                    </td>
                                    <td>{formatDateToDDMMYY(item.createdAt)}</td>
                                    <td>
                                        <div className="flex flex-wrap gap-3">
                                            <button
                                                onClick={() => startEdit(item)}
                                                className="text-[var(--customColor)] hover:underline flex items-center"
                                            >
                                                <i className="bi bi-pencil-square mr-1"></i> Edit
                                            </button>
                                            <button
                                                onClick={() => startDelete(item._id)}
                                                className="text-red-500 hover:underline flex items-center"
                                            >
                                                <i className="bi bi-trash mr-1"></i> Delete
                                            </button>
                                            {allProducts.some(p => p.type === 'Livestock' && p.penDistributions?.some(d => d.penId === item._id)) && (
                                                <button
                                                    onClick={() => setSelectedTransferPen(item)}
                                                    className="text-blue-500 hover:underline flex items-center"
                                                >
                                                    <i className="bi bi-arrow-left-right mr-1"></i> Transfer
                                                </button>
                                            )}
                                        </div>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                ) : (
                    <div className="relative flex flex-col items-center justify-center py-10">
                        <div className="not_found_text mb-4">No Pen Houses Found</div>
                        <Image
                            className="max-w-[200px] opacity-50"
                            alt="no record"
                            src="/images/not-found.png"
                            width={200}
                            height={200}
                        />
                    </div>
                )}
            </div>

            {loading && (
                <div className="flex w-full justify-center py-5">
                    <i className="bi bi-opencollective loading text-2xl"></i>
                </div>
            )}

            <div className="card_body sharp">
                <LinkedPagination url="/admin/operations/columns" count={count} page_size={page_size} />
            </div>

            {isForm && <PenForm />}
            {selectedTransferPen && (
                <TransferLivestockForm
                    fromPen={selectedTransferPen}
                    pens={pens}
                    onClose={() => setSelectedTransferPen(null)}
                />
            )}

            {editTarget && (
                <div
                    onClick={() => !savingQty && setEditTarget(null)}
                    className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
                >
                    <div
                        onClick={(e) => e.stopPropagation()}
                        className="card_body sharp w-full max-w-md border border-[var(--border)] relative shadow-2xl"
                    >
                        <button
                            type="button"
                            onClick={() => !savingQty && setEditTarget(null)}
                            className="absolute right-4 top-4 text-xl opacity-70 hover:text-[var(--customRedColor)] cursor-pointer"
                            title="Close"
                        >
                            <i className="bi bi-x-lg"></i>
                        </button>

                        <div className="custom_sm_title !text-lg mb-4">
                            Emergency Quantity Correction
                        </div>

                        <div className="space-y-4">
                            <div className="grid grid-cols-2 gap-3 p-3 rounded bg-[var(--secondary)] border border-[var(--border)] text-xs">
                                <div>
                                    <span className="opacity-60 block uppercase font-bold text-[10px]">Pen House</span>
                                    <span className="font-bold text-[var(--customColor)] text-sm">{editTarget.pen.name}</span>
                                </div>
                                <div>
                                    <span className="opacity-60 block uppercase font-bold text-[10px]">Product</span>
                                    <span className="font-bold text-[var(--text-title-color)] text-sm">{editTarget.product.name}</span>
                                </div>
                                <div className="col-span-2 pt-2 border-t border-[var(--border)]">
                                    <span className="opacity-60 block uppercase font-bold text-[10px]">Current Quantity</span>
                                    <span className="font-bold text-sm text-[var(--text-title-color)]">
                                        {Number(editTarget.product.unitPerPurchase) > 1
                                            ? `${Math.floor(editTarget.currentUnits / Number(editTarget.product.unitPerPurchase)).toLocaleString()} crates ${editTarget.currentUnits % Number(editTarget.product.unitPerPurchase)} pieces (${editTarget.currentUnits.toLocaleString()} pcs)`
                                            : `${editTarget.currentUnits.toLocaleString()} units`}
                                    </span>
                                </div>
                            </div>

                            {Number(editTarget.product.unitPerPurchase) > 1 ? (
                                <div className="grid grid-cols-2 gap-3">
                                    <div className="flex flex-col">
                                        <label className="label text-xs font-semibold">
                                            {editTarget.product.purchaseUnit || 'Crate'}s
                                        </label>
                                        <input
                                            type="number"
                                            inputMode="numeric"
                                            min="0"
                                            step="1"
                                            className="form-input border border-[var(--border)] focus:border-[var(--customColor)]"
                                            value={editCrates}
                                            onChange={(e) => setEditCrates(e.target.value.replace(/[^0-9]/g, ''))}
                                            placeholder="0"
                                        />
                                    </div>
                                    <div className="flex flex-col">
                                        <label className="label text-xs font-semibold">
                                            Pieces (0-{Number(editTarget.product.unitPerPurchase) - 1})
                                        </label>
                                        <input
                                            type="number"
                                            inputMode="numeric"
                                            min="0"
                                            max={Number(editTarget.product.unitPerPurchase) - 1}
                                            step="1"
                                            className="form-input border border-[var(--border)] focus:border-[var(--customColor)]"
                                            value={editPieces}
                                            onChange={(e) => setEditPieces(e.target.value.replace(/[^0-9]/g, ''))}
                                            placeholder="0"
                                        />
                                    </div>
                                </div>
                            ) : (
                                <div className="flex flex-col">
                                    <label className="label text-xs font-semibold">New Quantity (Units)</label>
                                    <input
                                        type="number"
                                        inputMode="numeric"
                                        min="0"
                                        step="1"
                                        className="form-input border border-[var(--border)] focus:border-[var(--customColor)]"
                                        value={editCrates}
                                        onChange={(e) => setEditCrates(e.target.value.replace(/[^0-9]/g, ''))}
                                        placeholder="0"
                                    />
                                </div>
                            )}

                            {(() => {
                                const uPP = Number(editTarget.product.unitPerPurchase) || 1
                                const nextUnits = computeEditedTotalUnits()
                                const diff = nextUnits - editTarget.currentUnits
                                return (
                                    <div className="px-3 py-2 rounded bg-[var(--secondary)] border border-[var(--border)] text-xs flex items-center justify-between">
                                        <span className="opacity-70">New Total:</span>
                                        <span className="font-bold text-[var(--success)]">
                                            {uPP > 1
                                                ? `${Math.floor(nextUnits / uPP).toLocaleString()} crates ${nextUnits % uPP} pieces`
                                                : `${nextUnits.toLocaleString()} units`}
                                            {diff !== 0 && (
                                                <span className={`ml-2 ${diff > 0 ? 'text-[var(--success)]' : 'text-[var(--customRedColor)]'}`}>
                                                    ({diff > 0 ? '+' : ''}{diff.toLocaleString()})
                                                </span>
                                            )}
                                        </span>
                                    </div>
                                )
                            })()}

                            <div className="flex flex-col">
                                <label className="label text-xs font-semibold">Reason (Optional)</label>
                                <input
                                    type="text"
                                    className="form-input border border-[var(--border)] focus:border-[var(--customColor)]"
                                    value={editReason}
                                    onChange={(e) => setEditReason(e.target.value)}
                                    placeholder="e.g. Emergency physical count correction"
                                />
                            </div>

                            <div className="flex justify-end gap-2 pt-2 border-t border-[var(--border)]">
                                <button
                                    type="button"
                                    disabled={savingQty}
                                    onClick={() => setEditTarget(null)}
                                    className="px-4 py-2 text-sm rounded-[5px] border border-[var(--border)] hover:bg-[var(--secondary)] cursor-pointer"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="button"
                                    disabled={savingQty}
                                    onClick={handleSavePenQuantity}
                                    className="custom_btn !mb-0 bg-[var(--customColor)] text-white text-sm"
                                >
                                    {savingQty ? (
                                        <>
                                            <i className="bi bi-opencollective loading mr-2"></i> Saving...
                                        </>
                                    ) : (
                                        <>
                                            <i className="bi bi-check-lg mr-1"></i> Save Correction
                                        </>
                                    )}
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </>
    )
}

export default PensPage
