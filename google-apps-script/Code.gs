function doPost(e) {
  try {
    const payload = JSON.parse(e.postData.contents);
    const expectedToken = PropertiesService.getScriptProperties().getProperty('SECRET_TOKEN');
    if (!expectedToken || payload.token !== expectedToken) {
      return ContentService.createTextOutput(JSON.stringify({ ok: false, error: 'Unauthorized' }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    let billsSheet = ss.getSheetByName('Patti_Bills');
    if (!billsSheet) {
      billsSheet = ss.insertSheet('Patti_Bills');
      billsSheet.appendRow([
        'Serial', 'Date', 'Lot', 'Shop', 'Farmer', 'Village', 'Mobile',
        'Crop', 'Buyer', 'Bags', 'Quintals', 'Rate', 'Gross',
        'Dallali_Label', 'Dallali_Amt', 'Cess_Amt', 'Hamali', 'Tuka',
        'Advance_Today', 'Earlier_Advance_Recovered', 'Net_Payout',
        'Payment_Mode', 'Payment_Status', 'Promised_Date', 'Synced_At'
      ]);
    }

    let advSheet = ss.getSheetByName('Farmer_Advances');
    if (!advSheet) {
      advSheet = ss.insertSheet('Farmer_Advances');
      advSheet.appendRow(['Farmer_Key', 'Farmer_Name', 'Village', 'Amount', 'Type', 'Note', 'Timestamp']);
    }

    (payload.items || []).forEach(function(item) {
      if (item.type === 'bill') {
        const b = item.data;
        billsSheet.appendRow([
          b.serial_number, b.date, b.lot_number, b.shop_name_snapshot,
          b.farmer_name, b.village_en + ' / ' + b.village_kn, b.mobile,
          b.crop, b.buyer, b.bags, b.weight_quintals, b.araju_rate, b.gross,
          b.dallali_attribution, b.dallali, b.cess, b.hamali, b.tuka,
          b.advance_today, b.earlier_advance_recovered, b.net,
          b.payment_mode, b.payment_status, b.promised_date || '', new Date().toISOString()
        ]);
      } else if (item.type === 'advance') {
        const a = item.data;
        advSheet.appendRow([
          a.farmerKey, a.farmer_name, a.village, a.amount, a.kind, a.note || '', a.timestamp
        ]);
      } else if (item.type === 'payment_update') {
        const p = item.data;
        const rows = billsSheet.getDataRange().getValues();
        for (var r = 1; r < rows.length; r++) {
          if (rows[r][0] === p.serial_number) {
            billsSheet.getRange(r + 1, 22).setValue(p.payment_mode);
            billsSheet.getRange(r + 1, 23).setValue(p.payment_status);
            billsSheet.getRange(r + 1, 24).setValue(p.promised_date || '');
            break;
          }
        }
      }
    });

    return ContentService.createTextOutput(JSON.stringify({ ok: true, count: (payload.items || []).length }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ ok: false, error: err.toString() }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}
