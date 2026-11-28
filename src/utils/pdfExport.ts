import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type {
  AdvanceRecord,
  BillMath,
  BillRecord,
  MerchantSettings,
} from '../types/mandi';
import {
  formatINR,
  getBillGrossAmount,
  isBillSold,
  round2,
  type BuyerLedgerEntry,
  type BuyerLedgerReport,
} from './calculations';

function money(val: number | undefined | null): string {
  return `Rs. ${formatINR(val)}`;
}

function asciiText(val: string | undefined | null, fallback = '-'): string {
  const s = String(val || '').trim();
  if (!s) return fallback;
  // Standard PDF Helvetica supports Latin-1; strip non-Latin-1 script characters cleanly
  const cleaned = s.replace(/[^\x20-\x7E]/g, '').replace(/\s+/g, ' ').trim();
  return cleaned || fallback;
}

function savePdfBlob(doc: jsPDF, filename: string): void {
  const blob = doc.output('blob');
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function addHeaderBanner(
  doc: jsPDF,
  title: string,
  subtitle: string,
  settings?: MerchantSettings
): number {
  const shop = asciiText(
    settings?.shopName,
    'MandiVani APMC Commission Agent'
  );
  const metaParts = [
    settings?.yardName ? `Yard: ${asciiText(settings.yardName)}` : '',
    settings?.licenseNumber ? `Lic: ${asciiText(settings.licenseNumber)}` : '',
  ].filter(Boolean);

  doc.setFillColor(20, 83, 45);
  doc.rect(14, 12, 182, 22, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(shop, 18, 21);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(metaParts.length ? metaParts.join('  |  ') : 'APMC Patti & Ledger', 18, 28);

  doc.setTextColor(28, 25, 23);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(asciiText(title), 14, 43);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(87, 83, 78);
  doc.text(asciiText(subtitle), 14, 49);

  return 54;
}

export function downloadSingleBillPdf(
  bill: BillRecord & Partial<BillMath>,
  settings?: MerchantSettings
): void {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const sold = isBillSold(bill);
  const serialLabel = bill.serial_number || `LOT-${bill.lot_number || 'DRAFT'}`;
  const statusLabel = sold
    ? 'SOLD TO BUYER'
    : 'NOT SOLD - AMOUNT PAYABLE TO FARMER';

  const startY = addHeaderBanner(
    doc,
    `APMC PATTI / BILL (${serialLabel})`,
    `Date: ${bill.date}  |  Lot #${asciiText(bill.lot_number)}  |  Status: ${statusLabel}`,
    settings
  );

  const farmerVillage = asciiText(bill.village_en) !== '-'
    ? asciiText(bill.village_en)
    : asciiText(bill.village_kn);

  const buyerSummary = sold
    ? [bill.buyer_company, bill.buyer, bill.buyer_mobile].filter(Boolean).map((x) => asciiText(x)).join(' / ')
    : 'Not Sold (Direct Farmer Settlement)';

  autoTable(doc, {
    startY,
    theme: 'grid',
    styles: { fontSize: 9, cellPadding: 2.5 },
    headStyles: { fillColor: [243, 239, 228], textColor: [20, 83, 45], fontStyle: 'bold' },
    head: [['Farmer Details', 'Buyer / Sale Status']],
    body: [
      [
        `Farmer: ${asciiText(bill.farmer_name, 'Farmer')}\nVillage: ${farmerVillage}\nMobile: ${asciiText(bill.mobile)}`,
        `Status: ${sold ? 'Sold / Billed' : 'Not Sold'}\n${buyerSummary}\nPayment: ${asciiText(bill.payment_status, 'Pending')} (${asciiText(bill.payment_mode, 'Cash')})`,
      ],
    ],
  });

  const afterInfoY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 5;

  const gross = bill.gross ?? getBillGrossAmount(bill);
  const dallali = Number(bill.dallali || 0);
  const cess = Number(bill.cess || 0);
  const combinedFee = round2(Math.max(dallali, cess));
  const hamali = Number(bill.hamali || 0);
  const tuka = Number(bill.tuka || 0);
  const otherDed = Number(bill.other_deductions || 0);
  const earlierRec = Number(bill.earlier_advance_recovered || 0);
  const advToday = Number(bill.advance_today || 0);
  const deductions = Number(
    bill.deductions ?? round2(combinedFee + hamali + tuka + otherDed + earlierRec + advToday)
  );
  const net = Number(bill.net ?? round2(gross - deductions));

  autoTable(doc, {
    startY: afterInfoY,
    theme: 'striped',
    styles: { fontSize: 9.5, cellPadding: 2.8 },
    headStyles: { fillColor: [20, 83, 45], textColor: [255, 255, 255] },
    head: [['Crop / Item', 'Bags', 'Net Weight', 'Araju Rate', 'Gross Value']],
    body: [
      [
        asciiText(bill.crop),
        String(Number(bill.bags) || 0),
        `${Number(bill.weight_quintals) || 0} Qtl`,
        `${money(bill.araju_rate)} / Qtl`,
        money(gross),
      ],
    ],
  });

  const afterCropY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 5;

  const dallaliLabel = `${asciiText(bill.dallali_attribution, 'Dallali Commission')}${
    cess > 0 ? ` (incl. APMC Cess ${money(cess)})` : ''
  }`;

  const tallyRows: Array<[string, string]> = [
    ['Gross Crop Value', money(gross)],
    [dallaliLabel, `-${money(combinedFee)}`],
    ['Hamali (Farmer, Optional)', `-${money(hamali)}`],
    ['Tuka / Tulai (Weighing)', `-${money(tuka)}`],
    ...(otherDed > 0 ? [['Other Deductions', `-${money(otherDed)}`] as [string, string]] : []),
    ['Earlier Advance Recovered', `-${money(earlierRec)}`],
    ['Advance Given Today', `-${money(advToday)}`],
    ['Total Deductions', `-${money(deductions)}`],
  ];
  const netRowIndex = tallyRows.length;
  tallyRows.push(['NET PAYOUT TO FARMER', money(net)]);
  if (Number(bill.buyer_hamali || 0) > 0) {
    tallyRows.push(['Buyer Hamali (Optional, Paid by Buyer)', money(bill.buyer_hamali)]);
  }

  autoTable(doc, {
    startY: afterCropY,
    theme: 'grid',
    styles: { fontSize: 9.5, cellPadding: 2.5 },
    headStyles: { fillColor: [240, 253, 244], textColor: [20, 83, 45] },
    columnStyles: { 1: { halign: 'right', fontStyle: 'bold' } },
    head: [['Deductions & Farmer Settlement Tally', 'Amount (INR)']],
    body: tallyRows,
    didParseCell: (data) => {
      if (data.row.index === netRowIndex) {
        data.cell.styles.fillColor = [220, 252, 231];
        data.cell.styles.textColor = [20, 83, 45];
        data.cell.styles.fontStyle = 'bold';
        data.cell.styles.fontSize = 11;
      }
    },
  });

  const finalY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;
  doc.setFontSize(8.5);
  doc.setTextColor(87, 83, 78);
  if (Number(bill.balance_remaining || 0) > 0) {
    doc.text(`Remaining Advance Balance: ${money(bill.balance_remaining)}`, 14, finalY);
  }
  doc.text(
    `Generated on ${new Date().toLocaleString('en-IN')}  |  ${bill.locked ? 'Finalized & Locked Patti' : 'Open Draft'}`,
    14,
    finalY + 6
  );

  const safeSerial = serialLabel.replace(/[^a-zA-Z0-9_-]+/g, '_');
  savePdfBlob(doc, `MandiVani_Patti_${safeSerial}_${bill.date || 'bill'}.pdf`);
}

export function downloadFarmerLedgerPdf(
  bills: BillRecord[],
  dateLabel: string,
  dateSlug: string,
  settings?: MerchantSettings
): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });

  doc.setFillColor(20, 83, 45);
  doc.rect(14, 12, 269, 18, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(
    `${asciiText(settings?.shopName, 'MandiVani APMC')} - Farmer Bills Ledger`,
    18,
    20
  );
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(`Period: ${dateLabel}  |  Total Bills: ${bills.length}`, 18, 26);

  const totalBags = bills.reduce((s, b) => s + (Number(b.bags) || 0), 0);
  const totalQtl = round2(bills.reduce((s, b) => s + (Number(b.weight_quintals) || 0), 0));
  const totalGross = round2(bills.reduce((s, b) => s + getBillGrossAmount(b), 0));
  const totalNet = round2(bills.reduce((s, b) => s + Number(b.net ?? getBillGrossAmount(b)), 0));

  autoTable(doc, {
    startY: 35,
    theme: 'grid',
    styles: { fontSize: 8.5, cellPadding: 2 },
    headStyles: { fillColor: [20, 83, 45], textColor: [255, 255, 255] },
    head: [
      [
        'Date',
        'Serial / Lot',
        'Farmer (Village)',
        'Crop',
        'Sale Status / Buyer',
        'Bags',
        'Qtl',
        'Rate',
        'Gross',
        'Net to Farmer',
        'Payment',
      ],
    ],
    body: [
      ...bills.map((b) => {
        const sold = isBillSold(b);
        const buyerCol = sold
          ? `Sold: ${asciiText(b.buyer_company || b.buyer)}`
          : 'Not Sold (Farmer Bill)';
        return [
          b.date,
          b.serial_number || `LOT #${asciiText(b.lot_number)}`,
          `${asciiText(b.farmer_name, 'Farmer')} (${asciiText(b.village_en || b.village_kn)})`,
          asciiText(b.crop),
          buyerCol,
          String(Number(b.bags) || 0),
          String(round2(Number(b.weight_quintals) || 0)),
          money(b.araju_rate),
          money(getBillGrossAmount(b)),
          money(b.net ?? getBillGrossAmount(b)),
          `${asciiText(b.payment_status, 'Pending')} (${asciiText(b.payment_mode, 'Cash')})`,
        ];
      }),
      [
        'TOTAL',
        `${bills.length} bill(s)`,
        '',
        '',
        '',
        String(totalBags),
        String(totalQtl),
        '',
        money(totalGross),
        money(totalNet),
        '',
      ],
    ],
  });

  savePdfBlob(doc, `MandiVani_Farmer_Ledger_${dateSlug}.pdf`);
}

export function downloadBuyersSummaryPdf(
  report: BuyerLedgerReport,
  dateLabel: string,
  dateSlug: string,
  settings?: MerchantSettings
): void {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const startY = addHeaderBanner(
    doc,
    `Buyers Summary Ledger (${dateLabel})`,
    `Active Buyers: ${report.overallTotals.buyerCount}  |  Sold Lots: ${report.overallTotals.totalBills}  |  Not Sold Lots: ${report.notSoldBills.length}`,
    settings
  );

  autoTable(doc, {
    startY,
    theme: 'grid',
    styles: { fontSize: 8.2, cellPadding: 2.1 },
    headStyles: { fillColor: [20, 83, 45], textColor: [255, 255, 255] },
    head: [
      ['Company Name', 'Buyer Name', 'Mobile', 'Lots', 'Bags', 'Qtl', 'Crop Amt', 'Hamali', 'Total Billed', 'Farmers'],
    ],
    body: [
      ...report.buyerEntries.map((e) => [
        asciiText(e.companyName),
        asciiText(e.buyerName),
        asciiText(e.mobile),
        String(e.totalBills),
        String(e.totalBags),
        String(round2(e.totalQuintals)),
        money(e.totalCropAmount),
        money(e.totalHamali),
        money(e.totalBilledAmount),
        e.farmerNames.length ? e.farmerNames.map((f) => asciiText(f)).join(', ') : '-',
      ]),
      [
        'TOTAL SOLD',
        `${report.buyerEntries.length} buyer(s)`,
        '',
        String(report.overallTotals.totalBills),
        String(report.overallTotals.totalBags),
        String(round2(report.overallTotals.totalQuintals)),
        money(report.overallTotals.totalCropAmount),
        money(report.overallTotals.totalBuyerHamali),
        money(report.overallTotals.totalBilledAmount),
        '',
      ],
      ...(report.notSoldBills.length > 0
        ? [
            [
              'NOT SOLD (Farmer)',
              `${report.notSoldBills.length} lot(s)`,
              '',
              String(report.notSoldBills.length),
              String(report.notSoldBags),
              String(round2(report.notSoldQuintals)),
              money(report.notSoldNetAmount),
              money(0),
              money(report.notSoldNetAmount),
              report.notSoldBills
                .map((b) => asciiText(b.farmer_name, 'Farmer'))
                .join(', '),
            ],
          ]
        : []),
    ],
  });

  savePdfBlob(doc, `MandiVani_Buyers_Summary_${dateSlug}.pdf`);
}

export function downloadSingleBuyerPdf(
  entry: BuyerLedgerEntry,
  dateLabel: string,
  dateSlug: string,
  settings?: MerchantSettings
): void {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const startY = addHeaderBanner(
    doc,
    `Buyer Purchase Statement: ${asciiText(entry.companyName)}`,
    `Buyer: ${asciiText(entry.buyerName)}  |  Mobile: ${asciiText(entry.mobile)}  |  Period: ${dateLabel}`,
    settings
  );

  autoTable(doc, {
    startY,
    theme: 'grid',
    styles: { fontSize: 8.2, cellPadding: 2 },
    headStyles: { fillColor: [20, 83, 45], textColor: [255, 255, 255] },
    head: [
      ['Date', 'Serial / Lot', 'Farmer (Village)', 'Crop', 'Bags', 'Qtl', 'Rate', 'Crop Amt', 'Hamali', 'Total Billed', 'Status'],
    ],
    body: [
      ...entry.bills.map((b) => {
        const cropAmt = getBillGrossAmount(b);
        const lotHamali = round2(Number(b.buyer_hamali) || 0);
        return [
          b.date,
          b.serial_number || `LOT #${asciiText(b.lot_number)}`,
          `${asciiText(b.farmer_name, 'Farmer')} (${asciiText(b.village_en || b.village_kn)})`,
          asciiText(b.crop),
          String(Number(b.bags) || 0),
          String(round2(Number(b.weight_quintals) || 0)),
          money(b.araju_rate),
          money(cropAmt),
          money(lotHamali),
          money(round2(cropAmt + lotHamali)),
          b.locked ? 'Finalized' : 'Open Draft',
        ];
      }),
      ...(entry.addedBuyerHamali > 0
        ? [
            [
              '-',
              'HAMALI',
              'Optional Buyer Hamali (Added at Billing)',
              '-',
              '-',
              '-',
              '-',
              money(0),
              money(entry.addedBuyerHamali),
              money(entry.addedBuyerHamali),
              'Buyer Hamali',
            ],
          ]
        : []),
      [
        'TOTAL',
        `${entry.totalBills} lot(s)`,
        `${entry.farmerNames.length} farmer(s)`,
        '',
        String(entry.totalBags),
        String(round2(entry.totalQuintals)),
        '',
        money(entry.totalCropAmount),
        money(entry.totalHamali),
        money(entry.totalBilledAmount),
        '',
      ],
    ],
  });

  const slug =
    `${entry.companyName}_${entry.buyerName}`
      .trim()
      .replace(/[^a-zA-Z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'Buyer';
  savePdfBlob(doc, `MandiVani_Buyer_${slug}_${dateSlug}.pdf`);
}

export function downloadAdvancesPdf(
  advances: Array<[string, AdvanceRecord]>,
  dateSlug: string,
  settings?: MerchantSettings
): void {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const startY = addHeaderBanner(
    doc,
    'Farmer Pending Advances Ledger',
    `Date: ${dateSlug}  |  Farmers with Pending Balance: ${advances.length}`,
    settings
  );

  const total = round2(advances.reduce((s, [, rec]) => s + (Number(rec.balance) || 0), 0));

  autoTable(doc, {
    startY,
    theme: 'grid',
    styles: { fontSize: 9, cellPadding: 2.5 },
    headStyles: { fillColor: [20, 83, 45], textColor: [255, 255, 255] },
    head: [['Farmer Name', 'Village', 'Pending Balance (INR)', 'Last Updated']],
    body: [
      ...advances.map(([, rec]) => [
        asciiText(rec.farmer_name),
        asciiText(rec.village),
        money(rec.balance),
        rec.updatedAt ? rec.updatedAt.slice(0, 10) : '-',
      ]),
      ['TOTAL', `${advances.length} farmer(s)`, money(total), ''],
    ],
  });

  savePdfBlob(doc, `MandiVani_Advances_${dateSlug}.pdf`);
}
