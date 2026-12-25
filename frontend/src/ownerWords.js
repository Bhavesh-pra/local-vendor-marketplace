const terms = `Deliveries & help|वितरण व मदत|डिलीवरी और मदद
Overview|आढावा|अवलोकन
POS|बिलिंग|बिलिंग
Stock|साठा|स्टॉक
Purchases|खरेदी|खरीद
Suppliers|पुरवठादार|आपूर्तिकर्ता
Expenses|खर्च|खर्च
Orders|ऑर्डर|ऑर्डर
Udhari|उधारी|उधार
Reports|अहवाल|रिपोर्ट
Bills|बिले|बिल
‹ Store|‹ दुकान|‹ दुकान
Refresh|पुन्हा पहा|रीफ्रेश
Customers & rewards|ग्राहक व बक्षिसे|ग्राहक और इनाम
Promotions|ऑफर|ऑफ़र
Member code (optional)|सदस्य कोड (ऐच्छिक)|सदस्य कोड (वैकल्पिक)
Confirm|मंजूर करा|पुष्टि करें
Cancel|रद्द|रद्द करें
Cash received|रोख मिळाली|नकद मिला
Charge approved account|उधारी नोंदवा|उधार दर्ज करें
I verified UPI receipt|UPI तपासले|UPI जाँचा
Print|छापा|प्रिंट
Remove|काढा|हटाएँ
Sync bills|बिले पाठवा|बिल सिंक करें
Merchandise sales|मालाची विक्री|सामान की बिक्री
Gross profit|एकूण नफा|सकल लाभ
Stock loss|मालाचे नुकसान|स्टॉक नुकसान
Net after recorded costs|निव्वळ रक्कम|शुद्ध राशि
Inventory at cost|साठा मूल्य|स्टॉक मूल्य
Customer dues|ग्राहक येणे|ग्राहक बकाया
Supplier dues|पुरवठादार देणे|आपूर्तिकर्ता बकाया
Excel report|Excel अहवाल|Excel रिपोर्ट
PDF report|PDF अहवाल|PDF रिपोर्ट
Save pack|पॅक जतन करा|पैक सहेजें
Adjust stock|साठा बदला|स्टॉक बदलें
Add supplier|पुरवठादार जोडा|आपूर्तिकर्ता जोड़ें
Phone|फोन|फोन
Address|पत्ता|पता
Barcode|बारकोड|बारकोड
Selling price ₹|विक्री दर ₹|बिक्री मूल्य ₹
Cost per pack ₹|खरेदी दर ₹|लागत ₹
Reorder at|पुन्हा मागणी|फिर मँगाएँ
Quantity|प्रमाण|मात्रा
Record expense|खर्च नोंदवा|खर्च दर्ज करें
Record repayment|जमा नोंदवा|भुगतान दर्ज करें
Download Excel template|Excel नमुना डाउनलोड|Excel नमूना डाउनलोड
Preview Excel changes|बदल पहा|बदलाव देखें
Low stock|कमी साठा|कम स्टॉक
Expiry within 30 days|३० दिवसांत मुदत संपेल|३० दिन में समाप्ति
Record stock change|साठा बदल नोंदवा|स्टॉक बदलाव दर्ज करें
Goods received|माल मिळाला|माल प्राप्त
Compare purchase prices|खरेदी दर तुलना|खरीद दर तुलना
Search product or barcode|उत्पादन किंवा बारकोड शोधा|उत्पाद या बारकोड खोजें
Today|आज|आज
7 days|७ दिवस|७ दिन
30 days|३० दिवस|३० दिन`;
const dict = new Map(terms.split('\n').map((s) => [s.split('|')[0], s.split('|')]));
export const translateOwner = (l) => (s) => {
  if (l === 'en' || typeof s !== 'string') return s;
  const k = s.split(' · ')[0];
  return (dict.get(k)?.[l === 'hi' ? 2 : 1] || k) + s.slice(k.length);
};
