import { getDhanSecurityId } from './dhanSecurityMap';

export interface StockItem {
  id: string;
  companyName: string;
  screenerUrl: string;
  symbol: string;
  lotSizeJun2026: number | null;
  lotSizeJul2026: number | null;
  lotSizeAug2026: number | null;
  securityId?: string;
  exchangeSegment?: 'NSE_EQ' | 'NSE_FNO';
  openPrice?: number | null;
  closePrice?: number | null;
  highPrice?: number | null;
  lowPrice?: number | null;
  first15mOpen?: number | null;
  first15mClose?: number | null;
  first15mHigh?: number | null;
  first15mLow?: number | null;
  first1mOpen?: number | null;
  first1mClose?: number | null;
  first1mHigh?: number | null;
  first1mLow?: number | null;
  volume?: number | null;
}

export const RAW_NIFTY_FUTURES_CSV = `All Companies,Screener,Symbol,Lot Size (Dec 2026),Lot Size (Jan 2027),Lot Size (Feb 2027)
"Nifty Bank","https://scanx.trade/stock-screener/index/nifty-bank","BANKNIFTY","30","30","30"
"Finnifty","https://scanx.trade/stock-screener/index/nifty-financial-services","FINNIFTY","60","60","60"
"Nifty Midcap Select","https://scanx.trade/stock-screener/index/nifty-midcap-select","MIDCPNIFTY","120","120","120"
"Nifty 50","https://scanx.trade/stock-screener/index/nifty-50","NIFTY","65","65","65"
"Nifty FPI 150","https://scanx.trade/stock-screener/index/nifty-fpi-150","NIFTYFPI","1100","1100","1100"
"Nifty Next 50","https://scanx.trade/stock-screener/index/nifty-next-50","NIFTYNXT50","25","25","25"
"360 One WAM","https://scanx.trade/company/360-one-wam-ltd","360ONE","500","500","500"
"ABB","https://scanx.trade/company/abb-ltd","ABB","125","125","125"
"Aditya Birla Capital","https://scanx.trade/company/aditya-birla-capital-ltd","ABCAPITAL","1550","1550","1550"
"Acutaas Chemicals","https://scanx.trade/company/acutaas-chemicals-ltd","ACUTAAS","150","150","150"
"Adani Energy Solutions","https://scanx.trade/company/adani-transmission-ltd","ADANIENSOL","675","675","675"
"Adani Enterprises","https://scanx.trade/company/adani-enterprises-ltd","ADANIENT","309","309","309"
"Adani Green Energy","https://scanx.trade/company/adani-green-energy-ltd","ADANIGREEN","600","600","600"
"Adani Ports & SEZ","https://scanx.trade/company/adani-ports-sez-ltd","ADANIPORTS","475","475","475"
"Adani Power","https://scanx.trade/company/adani-power-ltd","ADANIPOWER","3550","3550","3550"
"Alkem Laboratories","https://scanx.trade/company/alkem-laboratories-ltd","ALKEM","125","125","125"
"Amber Enterprises","https://scanx.trade/company/amber-enterprises-india-ltd","AMBER","100","100","100"
"Ambuja Cements","https://scanx.trade/company/ambuja-cements-ltd","AMBUJACEM","1200","1350","1350"
"Anand Rathi Wealth","https://scanx.trade/company/anand-rathi-wealth-ltd","ANANDRATHI","250","250","250"
"Angel One","https://scanx.trade/company/angel-broking-ltd","ANGELONE","2500","2500","2500"
"Apar Industries","https://scanx.trade/company/apar-industries-ltd","APARINDS","50","50","50"
"APL Apollo Tubes","https://scanx.trade/company/apl-apollo-tubes-ltd","APLAPOLLO","350","350","350"
"Apollo Hospitals","https://scanx.trade/company/apollo-hospitals-ltd","APOLLOHOSP","125","75","75"
"Ashok Leyland","https://scanx.trade/company/ashok-leyland-ltd","ASHOKLEY","5000","5000","5000"
"Asian Paints","https://scanx.trade/company/asian-paints-ltd","ASIANPAINT","250","250","250"
"Astral","https://scanx.trade/company/astral-poly-technik-ltd","ASTRAL","425","425","425"
"Ather Energy","https://scanx.trade/company/ather-energy-ltd","ATHERENERG","375","375","375"
"AU Small Finance Bank","https://scanx.trade/company/au-small-finance-bank-ltd","AUBANK","500","500","500"
"Aurobindo Pharma","https://scanx.trade/company/aurobindo-pharma-ltd","AUROPHARMA","550","550","550"
"Axis Bank","https://scanx.trade/company/axis-bank-ltd","AXISBANK","625","625","625"
"Bajaj Auto","https://scanx.trade/company/bajaj-auto-ltd","BAJAJ-AUTO","75","75","75"
"Bajaj Finserv","https://scanx.trade/company/bajaj-finserv-ltd","BAJAJFINSV","300","300","300"
"Bajaj Finance","https://scanx.trade/company/bajaj-finance-ltd","BAJFINANCE","750","750","750"
"Bandhan Bank","https://scanx.trade/company/bandhan-bank-ltd","BANDHANBNK","3600","3600","3600"
"Bank of Baroda","https://scanx.trade/company/bank-of-baroda-ltd","BANKBARODA","2925","2925","2925"
"Bank of India","https://scanx.trade/company/bank-of-india-ltd","BANKINDIA","5200","5200","5200"
"Bharat Dynamics","https://scanx.trade/company/bharat-dynamics-ltd","BDL","425","425","425"
"Bharat Electronics","https://scanx.trade/company/bharat-electronics-ltd","BEL","1425","1425","1425"
"Bharat Forge","https://scanx.trade/company/bharat-forge-ltd","BHARATFORG","500","500","500"
"Bharti Airtel","https://scanx.trade/company/bharti-airtel-ltd","BHARTIARTL","475","475","475"
"Bharat Heavy Electricals","https://scanx.trade/company/bhel-bharat-heavy-electricals-ltd","BHEL","2625","1250","1250"
"Biocon","https://scanx.trade/company/biocon-ltd","BIOCON","2500","2500","2500"
"Blue Star","https://scanx.trade/company/blue-star-ltd","BLUESTARCO","325","350","350"
"Bosch","https://scanx.trade/company/bosch-ltd","BOSCHLTD","25","15","15"
"Bharat Petroleum","https://scanx.trade/company/bharat-petroleum-ltd","BPCL","1975","1975","1975"
"Britannia Industries","https://scanx.trade/company/britannia-industries-ltd","BRITANNIA","125","125","125"
"BSE","https://scanx.trade/company/bse-ltd","BSE","200","200","200"
"CAMS","https://scanx.trade/company/cams-ltd","CAMS","825","825","825"
"Canara Bank","https://scanx.trade/company/canara-bank-ltd","CANBK","6750","6750","6750"
"CDSL","https://scanx.trade/company/central-depository-services-ltd","CDSL","475","475","475"
"CG Power & Industrial Solutions","https://scanx.trade/company/cg-power-and-industrial-solutions-ltd","CGPOWER","850","850","850"
"Cholamandalam Investment","https://scanx.trade/company/cholamandalam-investment-ltd","CHOLAFIN","625","300","300"
"Cipla","https://scanx.trade/company/cipla-ltd","CIPLA","425","425","425"
"Coal India","https://scanx.trade/company/coal-india-ltd","COALINDIA","1350","1350","1350"
"Cochin Shipyard","https://scanx.trade/company/cochin-shipyard-ltd","COCHINSHIP","400","400","400"
"Coforge","https://scanx.trade/company/coforge-ltd","COFORGE","475","475","475"
"Colgate Palmolive","https://scanx.trade/company/colgate-palmolive-ltd","COLPAL","275","275","275"
"Container Corporation of India","https://scanx.trade/company/container-corporation-of-india-ltd","CONCOR","1250","1250","1250"
"Coromandel International","https://scanx.trade/company/coromandel-international-ltd","COROMANDEL","300","300","300"
"Crompton Greaves","https://scanx.trade/company/crompton-greaves-consumer-electricals-ltd","CROMPTON","2150","2325","2325"
"City Union Bank","https://scanx.trade/company/city-union-bank-ltd","CUB","2325","2325","2325"
"Cummins","https://scanx.trade/company/cummins-india-ltd","CUMMINSIND","100","100","100"
"Dabur India","https://scanx.trade/company/dabur-india-ltd","DABUR","1250","1375","1375"
"Data Patterns","https://scanx.trade/company/data-patterns-india-ltd","DATAPATTNS","125","125","125"
"Delhivery","https://scanx.trade/company/delhivery-ltd","DELHIVERY","2075","2075","2075"
"Divis Laboratories","https://scanx.trade/company/divis-laboratories-ltd","DIVISLAB","100","100","100"
"Dixon Technologies","https://scanx.trade/company/dixon-technologies-ltd","DIXON","50","50","50"
"DLF","https://scanx.trade/company/dlf-ltd","DLF","950","950","950"
"Avenue Supermarts DMart","https://scanx.trade/company/dmart-avenue-supermarts-ltd","DMART","150","150","150"
"Dr Reddys Laboratories","https://scanx.trade/company/dr-reddys-laboratories-ltd","DRREDDY","625","625","625"
"Eicher Motors","https://scanx.trade/company/eicher-motors-ltd","EICHERMOT","100","100","100"
"Siemens Energy","https://scanx.trade/company/siemens-energy-ltd","ENRIN","175","175","175"
"Eternal","https://scanx.trade/company/zomato-ltd","ETERNAL","2425","2425","2425"
"Federal Bank","https://scanx.trade/company/federal-bank-ltd","FEDERALBNK","2500","2500","2500"
"Force Motors","https://scanx.trade/company/force-motors-ltd","FORCEMOT","25","30","30"
"Fortis Healthcare","https://scanx.trade/company/fortis-healthcare-ltd","FORTIS","775","775","775"
"GAIL","https://scanx.trade/company/gail-ltd","GAIL","3550","3550","3550"
"Glenmark Pharmaceuticals","https://scanx.trade/company/glenmark-pharmaceuticals-ltd","GLENMARK","375","375","375"
"GMR Airports","https://scanx.trade/company/gmr-infrastructure-ltd","GMRAIRPORT","6975","6975","6975"
"Godfrey Phillips","https://scanx.trade/company/godfrey-phillips-india-ltd","GODFRYPHLP","275","275","-"
"Godrej Consumer Products","https://scanx.trade/company/godrej-consumer-products-ltd","GODREJCP","500","600","600"
"Godrej Properties","https://scanx.trade/company/godrej-properties-ltd","GODREJPROP","325","325","325"
"Grasim Industries","https://scanx.trade/company/grasim-industries-ltd","GRASIM","250","250","250"
"GE Vernova T&D","https://scanx.trade/company/ge-td-india-ltd","GVT&D","125","125","125"
"Hindustan Aeronautics","https://scanx.trade/company/hal-hindustan-aeronautics-ltd","HAL","150","150","150"
"Havells","https://scanx.trade/company/havells-india-ltd","HAVELLS","500","500","500"
"HCL Technologies","https://scanx.trade/company/hcl-technologies-ltd","HCLTECH","400","400","400"
"HDFC AMC","https://scanx.trade/company/hdfc-asset-management-company-ltd","HDFCAMC","300","300","300"
"HDFC Bank","https://scanx.trade/company/hdfc-bank-ltd","HDFCBANK","650","750","750"
"HDFC Life Insurance","https://scanx.trade/company/hdfc-life-insurance-ltd","HDFCLIFE","1100","1100","1100"
"Hero Motocorp","https://scanx.trade/company/hero-motocorp-ltd","HEROMOTOCO","150","150","150"
"Hindalco Industries","https://scanx.trade/company/hindalco-industries-ltd","HINDALCO","700","700","700"
"Hindustan Petroleum","https://scanx.trade/company/hindustan-petroleum-ltd","HINDPETRO","2025","2025","2025"
"Hindustan Unilever","https://scanx.trade/company/hindustan-unilever-ltd","HINDUNILVR","300","300","300"
"Hindustan Zinc","https://scanx.trade/company/hindustan-zinc-ltd","HINDZINC","1225","1225","1225"
"Hyundai Motor India","https://scanx.trade/company/hyundai-motor-india-ltd","HYUNDAI","275","275","275"
"ICICI Bank","https://scanx.trade/company/icici-bank-ltd","ICICIBANK","700","700","700"
"ICICI Lombard General Insurance","https://scanx.trade/company/icici-lombard-general-insurance-ltd","ICICIGI","325","350","350"
"ICICI Life Insurance","https://scanx.trade/company/icici-life-insurance-ltd","ICICILIFE","925","1100","1100"
"Vodafone Idea","https://scanx.trade/company/vodafone-idea-ltd","IDEA","71475","36125","36125"
"IDFC First Bank","https://scanx.trade/company/idfc-first-bank-ltd","IDFCFIRSTB","9275","9275","9275"
"Indian Hotels Company","https://scanx.trade/company/indian-hotels-company-ltd","INDHOTEL","1000","1000","1000"
"Indian Bank","https://scanx.trade/company/indian-bank-ltd","INDIANB","1000","1000","1000"
"Interglobe Aviation","https://scanx.trade/company/indigo-interglobe-aviation-ltd","INDIGO","150","150","150"
"Indusind Bank","https://scanx.trade/company/indusind-bank-ltd","INDUSINDBK","700","700","700"
"Indus Towers","https://scanx.trade/company/bharti-infratel-ltd","INDUSTOWER","1700","1700","1700"
"Infosys","https://scanx.trade/company/infosys-ltd","INFY","400","500","500"
"Inox Wind","https://scanx.trade/company/inox-wind-ltd","INOXWIND","6400","-","-"
"Indian Oil Corporation","https://scanx.trade/company/indian-oil-corporation-ltd","IOC","4875","4875","4875"
"IRFC","https://scanx.trade/company/indian-railway-finance-corp-ltd","IRFC","5425","6450","6450"
"ITC","https://scanx.trade/company/itc-ltd","ITC","1725","1975","1975"
"Jindal Steel","https://scanx.trade/company/jindal-steel-ltd","JINDALSTEL","625","625","625"
"Jio Financial Services","https://scanx.trade/company/jio-financial-services-ltd","JIOFIN","2350","2350","2350"
"JSW Energy","https://scanx.trade/company/jsw-energy-ltd","JSWENERGY","1075","1075","1075"
"JSW Steel","https://scanx.trade/company/jsw-steel-ltd","JSWSTEEL","675","675","675"
"Jubilant FoodWorks","https://scanx.trade/company/jubilant-foodworks-ltd","JUBLFOOD","1250","1250","1250"
"Kalyan Jewellers","https://scanx.trade/company/kalyan-jewellers-ltd","KALYANKJIL","1350","1350","1350"
"Karur Vysya Bank","https://scanx.trade/company/karur-vysya-bank-ltd","KARURVYSYA","1550","1550","1550"
"Kaynes Technology India","https://scanx.trade/company/kaynes-technology-ltd","KAYNES","150","150","150"
"KEI Industries","https://scanx.trade/company/kei-industries-ltd","KEI","175","175","175"
"KFin Technologies","https://scanx.trade/company/kfin-technologies-ltd","KFINTECH","575","575","575"
"Kotak Bank","https://scanx.trade/company/kotak-mahindra-bank-ltd","KOTAKBANK","2000","2000","2000"
"KPIT Technologies","https://scanx.trade/company/kpit-technologies-ltd","KPITTECH","775","975","975"
"Laurus Labs","https://scanx.trade/company/laurus-labs-ltd","LAURUSLABS","425","425","425"
"LIC Housing Finance","https://scanx.trade/company/lic-housing-finance-ltd","LICHSGFIN","1000","1000","1000"
"LIC of India","https://scanx.trade/company/lic-of-india-ltd","LICI","1400","1400","1400"
"Lodha Developers","https://scanx.trade/company/macrotech-developers-ltd","LODHA","625","625","625"
"Larsen & Toubro","https://scanx.trade/company/lt-larsen-toubro-ltd","LT","175","175","175"
"L&T Finance","https://scanx.trade/company/lt-finance-holdings-ltd","LTF","2250","2250","2250"
"LTM","https://scanx.trade/company/lti-larsen-toubro-infotech-ltd","LTM","150","150","150"
"Lupin","https://scanx.trade/company/lupin-ltd","LUPIN","425","425","425"
"Mahindra & Mahindra","https://scanx.trade/company/mahindra-mahindra-ltd","M&M","200","200","200"
"Bank of Maharashtra","https://scanx.trade/company/bank-of-maharashtra-ltd","MAHABANK","6500","6500","6500"
"Manappuram Finance","https://scanx.trade/company/manappuram-finance-ltd","MANAPPURAM","3000","3000","3000"
"Mankind Pharma","https://scanx.trade/company/mankind-pharma-ltd","MANKIND","250","250","250"
"Marico","https://scanx.trade/company/marico-ltd","MARICO","1200","1200","1200"
"Maruti Suzuki","https://scanx.trade/company/maruti-suzuki-ltd","MARUTI","50","50","50"
"Max Healthcare Institute","https://scanx.trade/company/max-healthcare-institute-ltd","MAXHEALTH","525","525","525"
"Mazagon Dock Shipbuilders","https://scanx.trade/company/mazagon-dock-shipbuilders-ltd","MAZDOCK","225","225","225"
"MCX","https://scanx.trade/company/multi-commodity-exchange-ltd","MCX","225","225","225"
"Max Financial Services","https://scanx.trade/company/max-financial-services-ltd","MFSL","400","400","400"
"Samvardhana Motherson International","https://scanx.trade/company/motherson-sumi-systems-ltd","MOTHERSON","6150","6150","6150"
"Motilal Oswal Financial Services","https://scanx.trade/company/motilal-oswal-financial-services-ltd","MOTILALOFS","775","775","775"
"Mphasis","https://scanx.trade/company/mphasis-ltd","MPHASIS","275","275","275"
"Muthoot Finance","https://scanx.trade/company/muthoot-finance-ltd","MUTHOOTFIN","275","275","275"
"Nippon Life India AMC","https://scanx.trade/company/nippon-life-india-asset-management-ltd","NAM-INDIA","625","625","625"
"NALCO","https://scanx.trade/company/national-aluminium-company-ltd","NATIONALUM","1875","1875","1875"
"Info Edge","https://scanx.trade/company/naukri-info-edge-ltd","NAUKRI","550","550","550"
"Navin Fluorine International","https://scanx.trade/company/navin-fluorine-international-ltd","NAVINFLUOR","75","75","75"
"NBCC","https://scanx.trade/company/nbcc-ltd","NBCC","6500","6500","6500"
"Nestle","https://scanx.trade/company/nestle-india-ltd","NESTLEIND","500","500","500"
"NHPC","https://scanx.trade/company/nhpc-ltd","NHPC","6950","6950","6950"
"NMDC","https://scanx.trade/company/nmdc-ltd","NMDC","6750","6750","6750"
"NTPC","https://scanx.trade/company/ntpc-ltd","NTPC","1500","1600","1600"
"Nykaa","https://scanx.trade/company/nykaa-ltd","NYKAA","3125","1575","1575"
"Oberoi Realty","https://scanx.trade/company/oberoi-realty-ltd","OBEROIRLTY","350","350","350"
"Oracle Financial Services Software","https://scanx.trade/company/oracle-financial-services-software-ltd","OFSS","50","50","50"
"Oil India","https://scanx.trade/company/oil-india-ltd","OIL","1400","1400","1400"
"Oil & Natural Gas Corporation","https://scanx.trade/company/oil-natural-gas-corporation-ltd","ONGC","2250","2250","2250"
"Page Industries","https://scanx.trade/company/page-industries-ltd","PAGEIND","20","20","20"
"Patanjali Foods","https://scanx.trade/company/ruchi-soya-industries-ltd","PATANJALI","1075","1450","1450"
"One 97 Communications","https://scanx.trade/company/paytm-ltd","PAYTM","725","325","325"
"Persistent Systems","https://scanx.trade/company/persistent-systems-ltd","PERSISTENT","125","125","125"
"Petronet LNG","https://scanx.trade/company/petronet-lng-ltd","PETRONET","1900","1900","1900"
"Power Finance Corporation","https://scanx.trade/company/power-finance-corporation-ltd","PFC","1300","1525","1525"
"PG Electroplast","https://scanx.trade/company/pg-electroplast-ltd","PGEL","950","950","950"
"Phoenix Mills","https://scanx.trade/company/phoenix-mills-ltd","PHOENIXLTD","350","350","350"
"Pidilite Industries","https://scanx.trade/company/pidilite-industries-ltd","PIDILITIND","500","500","500"
"PI Industries","https://scanx.trade/company/pi-industries-ltd","PIIND","175","225","225"
"Punjab National Bank","https://scanx.trade/company/punjab-national-bank-ltd","PNB","8000","8000","8000"
"PNB Housing Finance","https://scanx.trade/company/pnb-housing-finance-ltd","PNBHOUSING","650","650","650"
"PB FinTech","https://scanx.trade/company/policy-bazaar-ltd","POLICYBZR","350","350","350"
"Polycab","https://scanx.trade/company/polycab-india-ltd","POLYCAB","125","75","75"
"Power Grid Corporation of India","https://scanx.trade/company/power-grid-corporation-of-india-ltd","POWERGRID","1900","1900","1900"
"Hitachi Energy","https://scanx.trade/company/abb-power-products-systems-ltd","POWERINDIA","25","25","25"
"Premier Energies","https://scanx.trade/company/premier-energies-ltd","PREMIERENE","650","650","650"
"Prestige Estates Projects","https://scanx.trade/company/prestige-estate-ltd","PRESTIGE","450","450","450"
"Radico Khaitan","https://scanx.trade/company/radico-khaitan-ltd","RADICO","150","150","150"
"RBL Bank","https://scanx.trade/company/rbl-bank-ltd","RBLBANK","3175","1275","1275"
"REC","https://scanx.trade/company/rural-electrification-corporation-ltd","RECLTD","1575","1675","1675"
"Reliance Industries","https://scanx.trade/company/reliance-industries-ltd","RELIANCE","500","500","500"
"Rail Vikas Nigam","https://scanx.trade/company/rail-vikas-nigam-ltd","RVNL","1925","2525","2525"
"Sagility","https://scanx.trade/company/sagility-india-ltd","SAGILITY","12000","12000","12000"
"Steel Authority of India","https://scanx.trade/company/steel-authority-of-india-ltd","SAIL","4700","4700","4700"
"SBI Cards","https://scanx.trade/company/sbi-cards-ltd","SBICARD","800","800","800"
"SBI Life Insurance","https://scanx.trade/company/sbi-life-insurance-ltd","SBILIFE","375","375","375"
"State Bank of India","https://scanx.trade/company/state-bank-of-india-ltd","SBIN","750","750","750"
"Shree Cement","https://scanx.trade/company/shree-cement-ltd","SHREECEM","25","25","25"
"Shriram Finance","https://scanx.trade/company/shriram-transport-finance-company-ltd","SHRIRAMFIN","825","825","825"
"Siemens","https://scanx.trade/company/siemens-ltd","SIEMENS","175","175","175"
"Solar Industries","https://scanx.trade/company/solar-industries-ltd","SOLARINDS","25","25","25"
"Sona BLW Precision Forgings","https://scanx.trade/company/sona-blw-precision-forgings-ltd","SONACOMS","1225","1225","1225"
"SRF","https://scanx.trade/company/srf-ltd","SRF","200","200","200"
"Sun Pharmaceutical","https://scanx.trade/company/sun-pharmaceutical-ltd","SUNPHARMA","350","350","350"
"Supreme Industries","https://scanx.trade/company/supreme-industries-ltd","SUPREMEIND","175","175","175"
"Suzlon Energy","https://scanx.trade/company/suzlon-ltd","SUZLON","12700","12700","12700"
"Swiggy","https://scanx.trade/company/swiggy-ltd","SWIGGY","1825","1925","1925"
"Syrma SGS","https://scanx.trade/company/syrma-sgs-ltd","SYRMA","325","325","325"
"Tata Consumer Products","https://scanx.trade/company/tata-consumer-products-ltd","TATACONSUM","550","550","550"
"Tata Elxsi","https://scanx.trade/company/tata-elxsi-ltd","TATAELXSI","125","175","175"
"Tata Power","https://scanx.trade/company/tata-power-ltd","TATAPOWER","1450","1450","1450"
"Tata Steel","https://scanx.trade/company/tata-steel-ltd","TATASTEEL","2750","2750","2750"
"Tata Consultancy Services","https://scanx.trade/company/tcs-tata-consultancy-services-ltd","TCS","225","250","250"
"Tech Mahindra","https://scanx.trade/company/tech-mahindra-ltd","TECHM","1200","1200","1200"
"Tube Investment","https://scanx.trade/company/tube-invest-of-india-ltd","TIINDIA","200","200","200"
"Titan","https://scanx.trade/company/titan-ltd","TITAN","175","175","175"
"Tata Motors Passenger Vehicles","https://scanx.trade/company/tata-motors-passenger-vehicles-ltd","TMPV","1600","1750","1750"
"Torrent Pharmaceuticals","https://scanx.trade/company/torrent-pharmaceuticals-ltd","TORNTPHARM","125","125","125"
"Trent","https://scanx.trade/company/trent-ltd","TRENT","225","225","225"
"TVS Motors","https://scanx.trade/company/tvs-motors-ltd","TVSMOTOR","175","175","175"
"Ujjivan Small Finance Bank","https://scanx.trade/company/ujjivan-small-finance-bank-ltd","UJJIVANSFB","8000","8000","8000"
"UltraTech Cement","https://scanx.trade/company/ultratech-cement-ltd","ULTRACEMCO","50","50","50"
"Union Bank of India","https://scanx.trade/company/union-bank-of-india-ltd","UNIONBANK","4425","4425","4425"
"United Spirits","https://scanx.trade/company/united-spirits-ltd","UNITDSPR","400","400","400"
"UNO Minda","https://scanx.trade/company/minda-industries-ltd","UNOMINDA","550","550","550"
"UPL","https://scanx.trade/company/upl-united-phosphorus-ltd","UPL","1355","1355","1355"
"Varun Beverages","https://scanx.trade/company/varun-beverages-ltd","VBL","1275","1275","1275"
"Vedanta","https://scanx.trade/company/vedanta-ltd","VEDL","1150","1975","1975"
"Vishal Mega Mart","https://scanx.trade/company/vishal-mega-mart-ltd","VMM","4850","4850","4850"
"Voltas","https://scanx.trade/company/voltas-ltd","VOLTAS","375","475","475"
"Waaree Energies","https://scanx.trade/company/waaree-energies-ltd","WAAREEENER","175","225","225"
"Wipro","https://scanx.trade/company/wipro-ltd","WIPRO","3000","3000","3000"
"Yes Bank","https://scanx.trade/company/yes-bank-ltd","YESBANK","31100","31100","31100"
"Zydus Life Science","https://scanx.trade/company/cadila-healthcare-ltd","ZYDUSLIFE","450","450","450"`;

export function parseCSVToStocks(csvText: string): StockItem[] {
  const lines = csvText.split('\n');
  if (lines.length < 2) return [];

  const stocks: StockItem[] = [];
  const headerLine = lines[0].toLowerCase();
  const headers = headerLine.split(',').map((h) => h.trim().replace(/^["']|["']$/g, ''));

  const companyIdx = headers.findIndex((h) => h.includes('company') || h.includes('name'));
  const symbolIdx = headers.findIndex((h) => h.includes('symbol') || h.includes('ticker') || h.includes('script'));
  const screenerIdx = headers.findIndex((h) => h.includes('screener') || h.includes('url'));
  
  const openIdx = headers.findIndex((h) => h.includes('open'));
  const closeIdx = headers.findIndex((h) => h.includes('close'));
  const volumeIdx = headers.findIndex((h) => h.includes('volume') || h.includes('qty'));

  const decIdx = headers.findIndex((h) => h.includes('dec') || h.includes('jun'));
  const janIdx = headers.findIndex((h) => h.includes('jan') || h.includes('jul'));
  const febIdx = headers.findIndex((h) => h.includes('feb') || h.includes('aug'));

  for (let i = 1; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;

    const cols = line.split(',').map((c) => c.trim().replace(/^["']|["']$/g, ''));
    if (cols.length >= 2) {
      const companyName = (companyIdx !== -1 ? cols[companyIdx] : cols[0]) || '';
      const screenerUrl = (screenerIdx !== -1 ? cols[screenerIdx] : cols[1]) || '';
      const symbol = (symbolIdx !== -1 ? cols[symbolIdx] : cols[2]) || cols[0] || '';

      const parseNum = (val?: string) => {
        if (!val || val === '-' || val === 'null' || val === 'undefined') return null;
        const cleaned = val.replace(/[^0-9.-]/g, '');
        const num = parseFloat(cleaned);
        return isNaN(num) ? null : num;
      };

      const openPrice = openIdx !== -1 ? parseNum(cols[openIdx]) : null;
      const closePrice = closeIdx !== -1 ? parseNum(cols[closeIdx]) : null;
      const volume = volumeIdx !== -1 ? parseNum(cols[volumeIdx]) : null;

      const lotSizeJun2026 = decIdx !== -1 ? parseNum(cols[decIdx]) : parseNum(cols[3]);
      const lotSizeJul2026 = janIdx !== -1 ? parseNum(cols[janIdx]) : parseNum(cols[4]);
      const lotSizeAug2026 = febIdx !== -1 ? parseNum(cols[febIdx]) : parseNum(cols[5]);

      const SAMPLE_PRICES: Record<string, { open: number; close: number; high: number; low: number; vol: number }> = {
        'NIFTY': { open: 25400.00, close: 25550.00, high: 25580.00, low: 25400.00, vol: 154000 },
        'BANKNIFTY': { open: 53200.00, close: 53600.00, high: 53680.00, low: 53200.00, vol: 98000 },
        'FINNIFTY': { open: 24200.00, close: 24350.00, high: 24400.00, low: 24180.00, vol: 75000 },
        'MIDCPNIFTY': { open: 12800.00, close: 12950.00, high: 13000.00, low: 12780.00, vol: 65000 },
        'ABB': { open: 7800.00, close: 8050.00, high: 8100.00, low: 7800.00, vol: 65000 },
        'ADANIENT': { open: 2950.00, close: 3040.00, high: 3060.00, low: 2950.00, vol: 88000 },
        'TCS': { open: 4100.00, close: 4180.00, high: 4200.00, low: 4100.00, vol: 42000 },
        'HDFCBANK': { open: 1720.00, close: 1760.00, high: 1770.00, low: 1720.00, vol: 120000 },
        'INFY': { open: 1825.50, close: 1860.25, high: 1875.00, low: 1820.00, vol: 75000 },
        'ICICIBANK': { open: 1250.00, close: 1285.50, high: 1290.00, low: 1248.00, vol: 95000 },
        'SBIN': { open: 810.00, close: 835.00, high: 840.00, low: 810.00, vol: 110000 },
        'RELIANCE': { open: 2980.00, close: 3040.00, high: 3055.00, low: 2980.00, vol: 140000 },
        'BAJFINANCE': { open: 6850.00, close: 7020.00, high: 7050.00, low: 6850.00, vol: 55000 },
        'AXISBANK': { open: 1180.50, close: 1210.75, high: 1215.00, low: 1175.00, vol: 48000 },
        'SUNPHARMA': { open: 1850.00, close: 1890.00, high: 1898.00, low: 1850.00, vol: 62000 },
        'BHARTIARTL': { open: 1650.00, close: 1690.00, high: 1700.00, low: 1650.00, vol: 72000 },
        'SYRMA': { open: 450.00, close: 468.50, high: 472.00, low: 448.00, vol: 45000 },
        'DATAPATTNS': { open: 2850.00, close: 2920.00, high: 2950.00, low: 2840.00, vol: 38000 },
        'SAGILITY': { open: 35.00, close: 37.20, high: 37.80, low: 34.50, vol: 85000 },
      };

      const sample = SAMPLE_PRICES[symbol.toUpperCase()];
      const finalOpen = openPrice !== null ? openPrice : sample?.open ?? 1000.00;
      const finalClose = closePrice !== null ? closePrice : sample?.close ?? 1010.00;
      const finalVolume = volume !== null ? volume : sample?.vol ?? 50000;

      stocks.push({
        id: `stock_${symbol}_${i}`,
        companyName: companyName || symbol,
        screenerUrl,
        symbol,
        lotSizeJun2026,
        lotSizeJul2026,
        lotSizeAug2026,
        securityId: getDhanSecurityId(symbol),
        openPrice: finalOpen,
        closePrice: finalClose,
        highPrice: sample?.high ?? finalOpen * 1.01,
        lowPrice: sample?.low ?? finalOpen * 0.99,
        first15mOpen: finalOpen,
        first15mClose: finalClose,
        first15mHigh: sample?.high ?? finalOpen * 1.01,
        first15mLow: sample?.low ?? finalOpen * 0.99,
        first1mOpen: finalOpen,
        first1mClose: finalClose,
        first1mHigh: sample?.high ?? finalOpen * 1.01,
        first1mLow: sample?.low ?? finalOpen * 0.99,
        volume: finalVolume
      });
    }
  }

  return stocks;
}

export const INITIAL_STOCKS = parseCSVToStocks(RAW_NIFTY_FUTURES_CSV);
