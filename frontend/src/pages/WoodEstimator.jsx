import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Pencil, Plus, Trash2, X, Settings2, Save, Download, Loader2, Check, Ruler, FileText } from 'lucide-react';
import toast from 'react-hot-toast';
import { calculateEstimate, ESTIMATION_ENGINE_VERSION } from '../utils/estimationEngine';
import { useAuth } from '../context/AuthContext';
import { api } from '../api';
import { patchEstimate } from '../utils/patchEstimate';
import { loadWoodTypes, formatCachedAt } from '../utils/woodTypes';

const PRODUCT_TEMPLATES = [
  { id: 'door_frame', name: 'Smart Door Frame' },
  { id: 'custom', name: 'Custom Blocks' },
  { id: 'standard_door', name: 'Standard Door' },
  { id: 'window_frame', name: 'Window Frame' },
];

const STANDARD_BLOCKS = {
  custom: [{ id: 'b1', pcs: '1', l: '', lu: 'ft', w: '', wu: 'in', t: '', tu: 'in' }],
  standard_door: [{ id: 'b1', pcs: '1', l: '7', lu: 'ft', w: '3', wu: 'ft', t: '1.5', tu: 'in' }],
  window_frame: [
     { id: 'b1', pcs: '1', l: '4', lu: 'ft', w: '4', wu: 'in', t: '2.5', tu: 'in' }, 
     { id: 'b2', pcs: '1', l: '4', lu: 'ft', w: '4', wu: 'in', t: '2.5', tu: 'in' }, 
     { id: 'b3', pcs: '1', l: '5', lu: 'ft', w: '4', wu: 'in', t: '2.5', tu: 'in' },
     { id: 'b4', pcs: '1', l: '5', lu: 'ft', w: '4', wu: 'in', t: '2.5', tu: 'in' },
  ]
};

const UnitInput = ({ label, value, onChange, unit, onUnitChange, placeholder, className = '' }) => {
  return (
    <div className={`flex-1 min-w-0 ${className}`}>
      {label && <label className="block text-xs font-medium text-gray-500 mb-1 truncate">{label}</label>}
      <div className="relative">
        <input 
          type="number" 
          value={value} 
          onChange={e => onChange(e.target.value)}
          className="input-field pr-7 sm:pr-9 text-xs sm:text-sm px-1.5 sm:px-3 font-semibold focus:bg-blue-50/90 focus:border-blue-600 focus:ring-2 focus:ring-blue-500/30" 
          placeholder={placeholder}
        />
        <button 
          type="button"
          onClick={() => onUnitChange(unit === 'ft' ? 'in' : 'ft')}
          className="absolute right-1 top-1/2 -translate-y-1/2 text-[9px] sm:text-[10px] uppercase font-bold text-blue-700 bg-blue-100 hover:bg-blue-200 px-1 sm:px-1.5 py-0.5 rounded transition-colors select-none"
        >
          {unit}
        </button>
      </div>
    </div>
  );
};

const TEMPLATES = [
  { id: 'custom', name: 'Custom Blocks (Blank)' },
  { id: 'door_frame', name: 'Door Frame (Smart Form)' },
  { id: 'standard_door', name: 'Standard Door' },
  { id: 'window_frame', name: 'Window Frame' },
];

export default function WoodEstimator() {
  const { user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [returnToOrder] = useState(() => location.state?.returnToOrder || null);
  const [returnToProduct] = useState(() => location.state?.returnToProduct || null);
  const [quoteAmount, setQuoteAmount] = useState(() => {
    if (location.state?.returnToProduct?.quotedAmount) {
      return String(location.state.returnToProduct.quotedAmount);
    }
    if (location.state?.returnToOrder?.quotedAmount) {
      return String(location.state.returnToOrder.quotedAmount);
    }
    if (location.state?.loadEstimate?.data?.quotedAmount) {
      return String(location.state.loadEstimate.data.quotedAmount);
    }
    return '';
  });
  const [activeTemplate, setActiveTemplate] = useState('custom');

  const [woodTypes, setWoodTypes] = useState([]);
  const [selectedWood, setSelectedWood] = useState(null);
  // Saving is only allowed once the wood prices have loaded. Before EST-01 a slow or failed
  // /wood-types request left a blank form on screen and "Attach" saved it over the real estimate.
  const [woodsState, setWoodsState] = useState('loading'); // loading | ok | error
  const [woodsCachedAt, setWoodsCachedAt] = useState(null); // set when using prices remembered in this browser
  const [missingWoodId, setMissingWoodId] = useState(null);
  const pendingWoodIdRef = useRef(location.state?.loadEstimate?.data?.selectedWoodId || null);

  const fetchWoods = useCallback(() => {
    setWoodsState('loading');
    loadWoodTypes()
      .then(({ woods: data, cachedAt }) => {
        setWoodsCachedAt(cachedAt);
        setWoodTypes(data);
        // The loaded estimate's wood wins over the last wood picked on this computer
        const wanted = pendingWoodIdRef.current;
        let pick = wanted ? data.find(w => w.id === wanted) : null;
        setMissingWoodId(wanted && !pick ? wanted : null);
        if (!pick) {
          try {
            const parsed = JSON.parse(localStorage.getItem('zenkar_selected_wood') || 'null');
            pick = parsed ? data.find(w => w.id === parsed.id) : null;
          } catch { /* ignore */ }
        }
        setSelectedWood(pick || data[0] || null);
        setWoodsState('ok');
      })
      .catch((e) => {
        console.error(e);
        setWoodsState('error');
      });
  }, []);

  useEffect(() => { fetchWoods(); }, [fetchWoods]);
  const woodsReady = woodsState === 'ok';
  const notReadyMessage = "Wood prices haven't loaded, so the estimate can't be saved yet. Nothing has been changed.";

  useEffect(() => {
    if (selectedWood) {
      localStorage.setItem('zenkar_selected_wood', JSON.stringify(selectedWood));
    }
  }, [selectedWood]);

  const [isWoodModalVisible, setWoodModalVisible] = useState(false);

  // General Block State
  const [blocks, setBlocks] = useState(STANDARD_BLOCKS.custom);

  // Door Frame Specific State
  const [dfThicknessOption, setDfThicknessOption] = useState('5x3'); 
  const [dfCustomW, setDfCustomW] = useState('');
  const [dfCustomWUnit, setDfCustomWUnit] = useState('in');
  const [dfCustomT, setDfCustomT] = useState('');
  const [dfCustomTUnit, setDfCustomTUnit] = useState('in');
  
  const [dfHeight, setDfHeight] = useState('7');
  const [dfHeightUnit, setDfHeightUnit] = useState('ft');
  const [dfWidth, setDfWidth] = useState('3.5');
  const [dfWidthUnit, setDfWidthUnit] = useState('ft');
  const [excludeBottomPiece, setExcludeBottomPiece] = useState(false);

  const [hasBorder, setHasBorder] = useState(false);
  const [borderThicknessOption, setBorderThicknessOption] = useState('4x1.5');
  const [borderCustomW, setBorderCustomW] = useState('');
  const [borderCustomWUnit, setBorderCustomWUnit] = useState('in');
  const [borderCustomT, setBorderCustomT] = useState('');
  const [borderCustomTUnit, setBorderCustomTUnit] = useState('in');
  
  const [borderHeight, setBorderHeight] = useState('7.5');
  const [borderHeightUnit, setBorderHeightUnit] = useState('ft');
  const [borderWidth, setBorderWidth] = useState('4.5');
  const [borderWidthUnit, setBorderWidthUnit] = useState('ft');

  const [hasArch, setHasArch] = useState(false);
  const [archHeight, setArchHeight] = useState('1');
  const [archHeightUnit, setArchHeightUnit] = useState('ft');

  // Labour and Carving State
  const [labourItems, setLabourItems] = useState([]);
  const [hasCarving, setHasCarving] = useState(false);
  const [carvings, setCarvings] = useState([{ id: 'c1', l: '', lu: 'in', w: '', wu: 'in', pcs: 1 }]);
  const [carvingRateOption, setCarvingRateOption] = useState('5');
  const [carvingRate, setCarvingRate] = useState('');
  const [mainCarvingFace, setMainCarvingFace] = useState('w');
  const [fittingLabour, setFittingLabour] = useState('1200');
  const [notes, setNotes] = useState(() =>
    location.state?.returnToProduct?.notes ||
    location.state?.returnToOrder?.notes ||
    location.state?.loadEstimate?.data?.notes ||
    ''
  );

  useEffect(() => {
    if (activeTemplate === 'door_frame') {
      if (hasBorder) {
        setFittingLabour('2000');
        setHasCarving(true);
      } else {
        setFittingLabour('1200');
      }
    }
  }, [hasBorder, activeTemplate]);

  // Wood Types Management
  const addWoodType = async () => {
    try {
      const data = await api.post('/wood-types', { name: 'New Wood', price: 0 });
      setWoodTypes([...woodTypes, data]);
    } catch (e) {
      console.error(e);
    }
  };

  const [saveModalVisible, setSaveModalVisible] = useState(false);
  const [saveEstimateName, setSaveEstimateName] = useState('');
  const [editingEstimateId, setEditingEstimateId] = useState(null);
  const [isSaving, setIsSaving] = useState(false);

  const [loadModalVisible, setLoadModalVisible] = useState(false);
  const [savedEstimates, setSavedEstimates] = useState([]);
  const [isLoadingEstimates, setIsLoadingEstimates] = useState(false);

  const getEstimatePayload = () => ({
    activeTemplate,
    selectedWoodId: selectedWood?.id,
    blocks,
    dfThicknessOption, dfCustomW, dfCustomWUnit, dfCustomT, dfCustomTUnit,
    dfHeight, dfHeightUnit, dfWidth, dfWidthUnit, excludeBottomPiece,
    hasBorder, borderThicknessOption, borderCustomW, borderCustomWUnit, borderCustomT, borderCustomTUnit,
    hasArch, archHeight, archHeightUnit,
    labourItems, hasCarving, carvings, carvingRateOption, carvingRate, mainCarvingFace, fittingLabour,
    quotedAmount: (quoteAmount !== '' && !isNaN(Number(quoteAmount))) ? Math.round(Number(quoteAmount)) : undefined,
    notes: (notes || '').trim() || undefined,
    version: ESTIMATION_ENGINE_VERSION
  });

  const saveEstimate = async () => {
    if (!woodsReady) { toast.error(notReadyMessage); return; }
    if (!saveEstimateName.trim()) return;
    setIsSaving(true);
    try {
      const data = getEstimatePayload();
      const res = await api.post('/saved-estimates', {
        name: saveEstimateName,
        data,
        totalCost: estimateData.finalCost,
        createdBy: user?.name || user?.username || 'admin'
      });
      if (res?.id) setEditingEstimateId(res.id);
      setSaveModalVisible(false);
    } catch (e) {
      console.error(e);
    } finally {
      setIsSaving(false);
    }
  };

  const updateExistingEstimate = async () => {
    if (!woodsReady) { toast.error(notReadyMessage); return; }
    if (!editingEstimateId || !saveEstimateName.trim()) return;
    setIsSaving(true);
    try {
      const data = getEstimatePayload();
      await api.put(`/saved-estimates/${editingEstimateId}`, {
        name: saveEstimateName,
        data,
        totalCost: estimateData.finalCost
      });
      setSaveModalVisible(false);
    } catch (e) {
      console.error(e);
    } finally {
      setIsSaving(false);
    }
  };

  const applyToOrder = async () => {
    if (!returnToOrder) return;
    if (!woodsReady) { toast.error(notReadyMessage); return; }
    setIsSaving(true);
    try {
      const data = getEstimatePayload();
      const finalCost = Math.round(estimateData.finalCost);
      const effectiveQuote = (quoteAmount !== '' && !isNaN(Number(quoteAmount))) 
        ? Math.round(Number(quoteAmount)) 
        : finalCost;

      const payload = {
        estimateData: {
          ...data,
          finalCost,
          quotedAmount: effectiveQuote
        },
        updateLinePrice: true,
        unitPrice: effectiveQuote
      };

      const hasValidItemId = returnToOrder.itemId && typeof returnToOrder.itemId === 'number' && !isNaN(returnToOrder.itemId);
      if (hasValidItemId) {
        const saved = await patchEstimate(`/orders/items/${returnToOrder.itemId}/estimate`, payload);
        if (!saved) return;
        toast.success(`Estimate applied to Order #${returnToOrder.orderId || ''}! (Quote: ₹${effectiveQuote.toLocaleString()})`);
        navigate(returnToOrder.returnUrl || `/orders/${returnToOrder.orderId}`);
      } else {
        toast.success(`Estimate configured for ${returnToOrder.productName || 'item'}! (Quote: ₹${effectiveQuote.toLocaleString()})`);
        navigate(returnToOrder.returnUrl || '/orders/new', {
          state: {
            appliedEstimate: {
              rowIndex: returnToOrder.rowIndex,
              productId: returnToOrder.productId,
              productName: returnToOrder.productName,
              product: returnToOrder.product,
              estimateData: payload.estimateData,
              finalCost,
              quotedAmount: effectiveQuote
            },
            savedFormData: returnToOrder.formData
          }
        });
      }
    } catch (e) {
      console.error(e);
      toast.error('Failed to apply estimate to order: ' + (e.response?.data?.message || e.message));
    } finally {
      setIsSaving(false);
    }
  };

  const applyToProduct = async () => {
    if (!returnToProduct) return;
    if (!woodsReady) { toast.error(notReadyMessage); return; }
    setIsSaving(true);
    try {
      const data = getEstimatePayload();
      const finalCost = Math.round(estimateData.finalCost);
      const effectiveQuote = (quoteAmount !== '' && !isNaN(Number(quoteAmount))) 
        ? Math.round(Number(quoteAmount)) 
        : finalCost;

      const payload = {
        estimateData: {
          ...data,
          finalCost,
          quotedAmount: effectiveQuote,
          totalVolumeCft: estimateData.totalCft || 0
        },
        updateUnitPrice: true,
        unitPrice: effectiveQuote
      };

      if (returnToProduct.productId) {
        const saved = await patchEstimate(`/products/${returnToProduct.productId}/estimate`, payload);
        if (!saved) return;
        toast.success(`Estimate attached to ${returnToProduct.productName || 'product'}! (Quote: ₹${effectiveQuote.toLocaleString()})`);
        navigate(returnToProduct.returnUrl || '/products');
      } else {
        toast.success(`Estimate configured for ${returnToProduct.productName || 'new product'}! (Quote: ₹${effectiveQuote.toLocaleString()})`);
        navigate(returnToProduct.returnUrl || '/products/new', {
          state: {
            appliedEstimate: {
              estimateData: payload.estimateData,
              finalCost,
              quotedAmount: effectiveQuote
            },
            savedFormData: {
              ...(returnToProduct.formData || {}),
              defaultUnitPrice: effectiveQuote,
              estimateData: payload.estimateData
            }
          }
        });
      }
    } catch (e) {
      console.error(e);
      toast.error('Failed to attach estimate to product: ' + (e.response?.data?.message || e.message));
    } finally {
      setIsSaving(false);
    }
  };

  useEffect(() => {
    if (loadModalVisible) {
      setIsLoadingEstimates(true);
      api.get('/saved-estimates')
        .then(data => setSavedEstimates(data))
        .catch(console.error)
        .finally(() => setIsLoadingEstimates(false));
    }
  }, [loadModalVisible]);

  const loadEstimate = (estimate) => {
    const { data } = estimate;
    setEditingEstimateId(estimate.id || null);
    setSaveEstimateName(estimate.name || '');
    setActiveTemplate(data.activeTemplate || 'custom');
    if (data.selectedWoodId) {
      pendingWoodIdRef.current = data.selectedWoodId;
      const wood = woodTypes.find(w => w.id === data.selectedWoodId);
      if (wood) setSelectedWood(wood);
      if (woodTypes.length > 0) setMissingWoodId(wood ? null : data.selectedWoodId);
    }
    setBlocks((data.blocks || STANDARD_BLOCKS.custom).map(b => ({
      ...b,
      pcs: b.pcs !== undefined && b.pcs !== '' ? String(b.pcs) : '1'
    })));
    
    setDfThicknessOption(data.dfThicknessOption || '5x3');
    setDfCustomW(data.dfCustomW || ''); setDfCustomWUnit(data.dfCustomWUnit || 'in');
    setDfCustomT(data.dfCustomT || ''); setDfCustomTUnit(data.dfCustomTUnit || 'in');
    setDfHeight(data.dfHeight || '7'); setDfHeightUnit(data.dfHeightUnit || 'ft');
    setDfWidth(data.dfWidth || '3.5'); setDfWidthUnit(data.dfWidthUnit || 'ft');
    setExcludeBottomPiece(!!data.excludeBottomPiece);
    
    setHasBorder(!!data.hasBorder);
    setBorderThicknessOption(data.borderThicknessOption || '4x1.5');
    setBorderCustomW(data.borderCustomW || ''); setBorderCustomWUnit(data.borderCustomWUnit || 'in');
    setBorderCustomT(data.borderCustomT || ''); setBorderCustomTUnit(data.borderCustomTUnit || 'in');
    
    setHasArch(!!data.hasArch);
    setArchHeight(data.archHeight || data.archWidth || '1');
    setArchHeightUnit(data.archHeightUnit || data.archWidthUnit || 'ft');
    
    setLabourItems(data.labourItems || []);
    setHasCarving(!!data.hasCarving);
    setCarvings((data.carvings || [{ id: 'c1', l: '', lu: 'in', w: '', wu: 'in', pcs: 1 }]).map(c => ({ ...c, pcs: c.pcs !== undefined ? c.pcs : 1 })));
    setCarvingRateOption(data.carvingRateOption || '5');
    setCarvingRate(data.carvingRate || '');
    setMainCarvingFace(data.mainCarvingFace || 'w');
    setFittingLabour(data.fittingLabour || '1200');
    setNotes(data.notes || '');
    if (data.quotedAmount !== undefined && data.quotedAmount !== null) {
      setQuoteAmount(String(Math.round(Number(data.quotedAmount))));
    }
    
    setLoadModalVisible(false);
  };

  // Show the saved estimate straight away (EST-01); its wood is selected when the prices arrive.
  const initialEstimateLoaded = useRef(false);
  useEffect(() => {
    if (location.state?.loadEstimate && !initialEstimateLoaded.current) {
      initialEstimateLoaded.current = true;
      loadEstimate(location.state.loadEstimate);
      window.history.replaceState({}, document.title)
    }
  }, [location.state]);

  const deleteSavedEstimate = async (id) => {
    try {
      await api.delete(`/saved-estimates/${id}`);
      setSavedEstimates(savedEstimates.filter(s => s.id !== id));
    } catch (e) {
      console.error(e);
    }
  };

  const updateWoodTypeLocal = (id, field, value) => {
    setWoodTypes(woodTypes.map(w => w.id === id ? { ...w, [field]: value } : w));
    if (selectedWood?.id === id) {
      setSelectedWood(prev => ({ ...prev, [field]: value }));
    }
  };

  const saveWoodType = async (id) => {
    const wood = woodTypes.find(w => w.id === id);
    if (!wood) return;
    try {
      await api.put(`/wood-types/${id}`, { name: wood.name, price: parseFloat(wood.price) || 0 });
    } catch (e) { console.error(e); }
  };

  const applyTemplate = (templateId) => {
    setActiveTemplate(templateId);
    if (STANDARD_BLOCKS[templateId]) {
      setBlocks(STANDARD_BLOCKS[templateId].map(b => ({ ...b, pcs: b.pcs || '1', id: Date.now().toString() + Math.random() })));
    }
    
    if (templateId === 'door_frame') {
      setLabourItems([
        { id: 'l1', desc: 'Fitting', amount: '2000' },
        { id: 'l2', desc: 'Finishing', amount: '2000' }
      ]);
    } else {
      setLabourItems([{ id: '1', desc: 'Making Charges', amount: '' }]);
    }
  };

  const addBlock = () => setBlocks([...blocks, { id: Date.now().toString(), pcs: '1', l: '', lu: 'ft', w: '', wu: 'in', t: '', tu: 'in' }]);
  const removeBlock = (id) => setBlocks(blocks.filter(b => b.id !== id));
  const updateBlock = (id, field, value) => {
    setBlocks(blocks.map(b => b.id === id ? { ...b, [field]: value } : b));
  };

  const addLabourItem = () => setLabourItems([...labourItems, { id: Date.now().toString(), desc: '', amount: '' }]);
  const removeLabourItem = (id) => setLabourItems(labourItems.filter(l => l.id !== id));
  const updateLabourItem = (id, field, value) => {
    setLabourItems(labourItems.map(l => l.id === id ? { ...l, [field]: value } : l));
  };

  const addCarving = () => setCarvings([...carvings, { id: Date.now().toString(), l: '', lu: 'in', w: '', wu: 'in', pcs: 1 }]);
  const removeCarving = (id) => setCarvings(carvings.filter(c => c.id !== id));
  const updateCarving = (id, field, value) => {
    setCarvings(carvings.map(c => c.id === id ? { ...c, [field]: value } : c));
  };

  const currentStateData = {
    activeTemplate, selectedWoodId: selectedWood?.id, blocks,
    dfThicknessOption, dfCustomW, dfCustomWUnit, dfCustomT, dfCustomTUnit,
    dfHeight, dfHeightUnit, dfWidth, dfWidthUnit, excludeBottomPiece,
    hasBorder, borderThicknessOption, borderCustomW, borderCustomWUnit, borderCustomT, borderCustomTUnit,
    hasArch, archHeight, archHeightUnit,
    labourItems, hasCarving, carvings, carvingRateOption, carvingRate, mainCarvingFace, fittingLabour
  };

  const estimateData = useMemo(() => calculateEstimate(currentStateData, woodTypes), [
    currentStateData, woodTypes
  ]);

  const {
    computedBlocks,
    totalVolumeCft: totalCft,
    totalWoodCost: woodCost,
    totalCarvingArea,
    totalCarvingCost,
    innerDimensions,
    computedCarvingBlocks,
    finishingLabour,
    totalLabour,
    profitMargin,
    finalCost,
    inventoryError
  } = estimateData;

  return (
    <div className="flex flex-col min-h-full bg-white pb-24">
      {returnToOrder && (
        <div className="bg-amber-400 text-gray-950 px-3 sm:px-4 py-2 sm:py-2.5 font-bold flex flex-wrap items-center justify-between gap-2 border-b-2 border-amber-500 shadow-md sticky top-0 z-40">
          <div className="flex items-center gap-2 min-w-0">
            <Ruler className="w-4 h-4 shrink-0 text-gray-900" />
            <span className="text-xs sm:text-sm truncate">
              Estimate for <strong>{returnToOrder.productName || 'Item'}</strong> {returnToOrder.orderId ? `(Order #${returnToOrder.orderId})` : '(New Order)'}
            </span>
          </div>
          <div className="flex items-center gap-2 flex-wrap shrink-0">
            {/* Calculated estimate badge */}
            <div className="hidden sm:inline-flex items-center px-2 py-1 rounded-lg text-xs font-black text-gray-900 bg-amber-300/80 border border-amber-500/40" title="Calculated Estimate Cost">
              Est: ₹{finalCost.toFixed(0)}
            </div>

            {/* Quote amount field */}
            <div className="flex items-center gap-1 bg-white px-2.5 py-1 rounded-lg border-2 border-gray-900 shadow-2xs">
              <span className="text-[10px] sm:text-xs font-bold text-gray-600 uppercase">Quote: ₹</span>
              <input
                type="number"
                value={quoteAmount}
                onChange={(e) => setQuoteAmount(e.target.value)}
                placeholder={Math.round(finalCost).toString()}
                className="w-20 sm:w-24 text-right font-black text-xs sm:text-sm text-gray-900 focus:outline-none bg-transparent"
                title="Customer Quote (Price to quote customer)"
              />
            </div>

            <button
              onClick={() => {
                navigate(returnToOrder.returnUrl || (returnToOrder.orderId ? `/orders/${returnToOrder.orderId}` : '/orders/new'), {
                  state: { savedFormData: returnToOrder.formData }
                });
              }}
              className="px-2 sm:px-2.5 py-1 bg-white hover:bg-gray-100 text-gray-900 rounded-lg text-xs font-bold transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              onClick={applyToOrder}
              disabled={isSaving || !woodsReady}
              className="px-3 sm:px-3.5 py-1 bg-gray-900 hover:bg-black text-white rounded-lg text-xs font-bold flex items-center gap-1.5 shadow-sm transition-colors disabled:opacity-50 cursor-pointer"
            >
              {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5 text-amber-400" />}
              <span>Apply to Order</span>
            </button>
          </div>
        </div>
      )}

      {returnToProduct && (
        <div className="bg-amber-400 text-gray-950 px-3 sm:px-4 py-2 sm:py-2.5 font-bold flex flex-wrap items-center justify-between gap-2 border-b-2 border-amber-500 shadow-md sticky top-0 z-40">
          <div className="flex items-center gap-2 min-w-0">
            <Ruler className="w-4 h-4 shrink-0 text-gray-900" />
            <span className="text-xs sm:text-sm truncate">
              Estimate for <strong>{returnToProduct.productName || 'Product'}</strong> (Product Catalogue)
            </span>
          </div>
          <div className="flex items-center gap-2 flex-wrap shrink-0">
            {/* Calculated estimate badge */}
            <div className="hidden sm:inline-flex items-center px-2 py-1 rounded-lg text-xs font-black text-gray-900 bg-amber-300/80 border border-amber-500/40" title="Calculated Estimate Cost">
              Est: ₹{finalCost.toFixed(0)}
            </div>

            {/* Quote amount field */}
            <div className="flex items-center gap-1 bg-white px-2.5 py-1 rounded-lg border-2 border-gray-900 shadow-2xs">
              <span className="text-[10px] sm:text-xs font-bold text-gray-600 uppercase">Quote: ₹</span>
              <input
                type="number"
                value={quoteAmount}
                onChange={(e) => setQuoteAmount(e.target.value)}
                placeholder={Math.round(finalCost).toString()}
                className="w-20 sm:w-24 text-right font-black text-xs sm:text-sm text-gray-900 focus:outline-none bg-transparent"
                title="Customer Quote (Price to quote customer)"
              />
            </div>

            <button
              onClick={() => {
                navigate(returnToProduct.returnUrl || '/products', {
                  state: returnToProduct.formData ? { savedFormData: returnToProduct.formData } : undefined
                });
              }}
              className="px-2 sm:px-2.5 py-1 bg-white hover:bg-gray-100 text-gray-900 rounded-lg text-xs font-bold transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              onClick={applyToProduct}
              disabled={isSaving || !woodsReady}
              className="px-3 sm:px-3.5 py-1 bg-gray-900 hover:bg-black text-white rounded-lg text-xs font-bold flex items-center gap-1.5 shadow-sm transition-colors disabled:opacity-50 cursor-pointer"
            >
              {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5 text-amber-400" />}
              <span>Attach to Product</span>
            </button>
          </div>
        </div>
      )}

      {woodsState !== 'ok' && (
        <div
          role="alert"
          className={`px-4 py-2 text-sm font-semibold flex items-center justify-between gap-3 ${woodsState === 'error' ? 'bg-red-50 text-red-800 border-b border-red-200' : 'bg-gray-50 text-gray-600 border-b border-gray-200'}`}
        >
          <span className="flex items-center gap-2">
            {woodsState === 'loading' && <Loader2 className="w-4 h-4 animate-spin" />}
            {woodsState === 'error'
              ? "Couldn't load wood prices from the server, and none are saved in this browser yet. Saving is turned off so nothing gets overwritten."
              : 'Loading wood prices… saving is available once they arrive.'}
          </span>
          {woodsState === 'error' && (
            <button onClick={fetchWoods} className="px-3 py-1 rounded-lg bg-red-700 text-white text-xs font-bold">
              Try again
            </button>
          )}
        </div>
      )}
      {woodsReady && woodsCachedAt && (
        <div role="status" className="px-4 py-2 text-sm font-semibold bg-amber-50 text-amber-900 border-b border-amber-200 flex items-center justify-between gap-3">
          <span>Server not reachable: using wood prices saved in this browser on {formatCachedAt(woodsCachedAt)}. Estimates work; attaching to a product or order needs the server.</span>
          <button onClick={fetchWoods} className="px-3 py-1 rounded-lg bg-amber-700 text-white text-xs font-bold">Try again</button>
        </div>
      )}
            {woodsReady && missingWoodId && (
        <div role="status" className="px-4 py-2 text-sm font-semibold bg-amber-50 text-amber-900 border-b border-amber-200">
          This estimate used a wood that is no longer in the price list ({missingWoodId}). Pick the wood again before saving; the total below uses {selectedWood?.name || 'the first wood'}.
        </div>
      )}

      <div className="p-4 md:p-6 bg-white border-b-8 border-gray-900 flex justify-between items-center gap-2">
        <div className="flex items-center gap-3 min-w-0">
          <h1 className="text-xl md:text-2xl font-bold text-gray-900 truncate">Product Estimation</h1>
          {editingEstimateId && (
            <div className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-bold text-blue-700 bg-blue-50 border border-blue-200 rounded-lg shrink-0">
              <Pencil className="w-3 h-3" />
              <span className="truncate max-w-[150px]">Editing: {saveEstimateName}</span>
              <button
                onClick={() => {
                  setEditingEstimateId(null);
                  setSaveEstimateName('');
                }}
                className="ml-1 text-blue-400 hover:text-blue-900"
                title="Create as new"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          )}
        </div>
        <div className="flex gap-2 shrink-0">
          <button 
            onClick={() => setLoadModalVisible(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-bold text-gray-900 border-2 border-gray-900 hover:bg-gray-100 rounded-lg transition-colors"
          >
            <Download className="w-4 h-4" />
            <span className="hidden sm:inline">Load</span>
          </button>
          <button 
            onClick={() => setSaveModalVisible(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-bold text-white bg-gray-900 hover:bg-gray-800 rounded-lg shadow-sm transition-colors"
          >
            <Save className="w-4 h-4" />
            <span className="hidden sm:inline">{editingEstimateId ? 'Save / Update' : 'Save'}</span>
          </button>
        </div>
      </div>

      <div className="max-w-4xl mx-auto w-full flex flex-col">
        <section className="bg-white p-3 md:p-4 border-b-4 border-gray-900">
          <h2 className="text-xs font-bold text-gray-500 mb-2 uppercase tracking-wider">1. Choose Product</h2>
          <div className="flex gap-2 overflow-x-auto pb-2 snap-x">
            {TEMPLATES.map(template => (
              <button
                key={template.id}
                onClick={() => applyTemplate(template.id)}
                className={`flex-shrink-0 w-auto px-3 py-1.5 rounded-md border-2 text-xs text-left transition-all snap-start whitespace-nowrap ${
                  activeTemplate === template.id 
                    ? 'border-gray-900 bg-gray-900 text-white font-semibold shadow-sm' 
                    : 'border-gray-200 bg-white hover:border-gray-300 text-gray-700 font-medium'
                }`}
              >
                {template.name}
              </button>
            ))}
          </div>
        </section>

        <section className="bg-white p-3 md:p-4 border-b-4 border-gray-900">
          <div className="flex justify-between items-center mb-2">
            <h2 className="text-xs font-bold text-gray-500 uppercase tracking-wider">2. Select Wood Type</h2>
            <button 
              onClick={() => setWoodModalVisible(true)}
              className="flex items-center gap-1 px-2 py-1 text-[10px] uppercase font-bold text-gray-900 bg-gray-200 hover:bg-gray-300 rounded transition-colors"
            >
              <Pencil className="w-3 h-3" />
              Edit
            </button>
          </div>
          <div className="flex gap-2 overflow-x-auto pb-2 snap-x">
            {woodTypes.map(wood => (
              <button
                key={wood.id}
                onClick={() => setSelectedWood(wood)}
                className={`flex-shrink-0 w-32 p-2 rounded-md border-2 text-left transition-all snap-start ${
                  selectedWood?.id === wood.id 
                    ? 'border-gray-900 bg-gray-900 shadow-sm' 
                    : 'border-gray-200 bg-white hover:border-gray-300'
                }`}
              >
                <div className={`text-xs font-bold ${selectedWood?.id === wood.id ? 'text-white' : 'text-gray-700'}`}>
                  {wood.name}
                </div>
                <div className={`text-[10px] mt-0.5 ${selectedWood?.id === wood.id ? 'text-gray-300' : 'text-gray-500'}`}>
                  ₹{wood.price}/cft
                </div>
              </button>
            ))}
          </div>
        </section>

        <section className="bg-white p-3 md:p-4 border-b-4 border-gray-900">
          <div className="flex justify-between items-center mb-3">
            <h2 className="text-xs font-bold text-gray-500 uppercase tracking-wider">3. Customize Dimensions</h2>
          </div>
          
          {activeTemplate === 'door_frame' ? (
            <div className="space-y-6">
              <div className="bg-gray-50 p-4 md:p-5 rounded-xl border-2 border-gray-900 space-y-4 shadow-sm">
                <h3 className="font-bold text-gray-900 flex items-center gap-2">
                  <Settings2 className="w-4 h-4 text-gray-900" />
                  Main Frame Specs
                </h3>
                
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  <div>
                    <label className="block text-xs font-bold text-gray-600 mb-2 uppercase tracking-wide">Thickness (W x T)</label>
                    <div className="flex gap-2 flex-wrap">
                      {['5x3', '6x4', 'custom'].map(opt => (
                        <button
                          key={opt}
                          onClick={() => setDfThicknessOption(opt)}
                          className={`px-4 py-2 rounded-lg text-sm font-bold border-2 transition-colors ${
                            dfThicknessOption === opt 
                              ? 'bg-gray-900 border-gray-900 text-white shadow-sm' 
                              : 'bg-white border-gray-200 text-gray-500 hover:border-gray-300 hover:bg-gray-50'
                          }`}
                        >
                          {opt === 'custom' ? 'Custom' : opt}
                        </button>
                      ))}
                    </div>
                    {dfThicknessOption === 'custom' && (
                      <div className="flex gap-2 mt-3">
                        <UnitInput 
                          value={dfCustomW} 
                          onChange={setDfCustomW} 
                          unit={dfCustomWUnit} 
                          onUnitChange={setDfCustomWUnit} 
                          placeholder="W" 
                        />
                        <span className="self-center text-gray-400 font-bold">x</span>
                        <UnitInput 
                          value={dfCustomT} 
                          onChange={setDfCustomT} 
                          unit={dfCustomTUnit} 
                          onUnitChange={setDfCustomTUnit} 
                          placeholder="T" 
                        />
                      </div>
                    )}
                  </div>

                  <div className="flex gap-3">
                    <UnitInput 
                      label="Height" 
                      value={dfHeight} 
                      onChange={setDfHeight} 
                      unit={dfHeightUnit} 
                      onUnitChange={setDfHeightUnit} 
                      placeholder="7" 
                    />
                    <UnitInput 
                      label="Width" 
                      value={dfWidth} 
                      onChange={setDfWidth} 
                      unit={dfWidthUnit} 
                      onUnitChange={setDfWidthUnit} 
                      placeholder="3.5" 
                    />
                  </div>
                </div>

                <div className="pt-4 border-t border-gray-200 space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-gray-600 mb-2 uppercase tracking-wide">Front Face (Carving Side)</label>
                    {(() => {
                      let w = 5, t = 3;
                      if (dfThicknessOption === '6x4') { w = 6; t = 4; }
                      else if (dfThicknessOption === 'custom') { 
                        w = parseFloat(dfCustomW) || 0; 
                        t = parseFloat(dfCustomT) || 0; 
                      }
                      return (
                        <div className="flex gap-2">
                          <button onClick={() => setMainCarvingFace('w')} className={`px-4 py-2 rounded-lg text-sm font-bold border-2 transition-colors ${mainCarvingFace === 'w' ? 'bg-gray-900 border-gray-900 text-white shadow-sm' : 'bg-white text-gray-500 hover:border-gray-300 hover:bg-gray-50'}`}>Width ({w}")</button>
                          <button onClick={() => setMainCarvingFace('t')} className={`px-4 py-2 rounded-lg text-sm font-bold border-2 transition-colors ${mainCarvingFace === 't' ? 'bg-gray-900 border-gray-900 text-white shadow-sm' : 'bg-white text-gray-500 hover:border-gray-300 hover:bg-gray-50'}`}>Thickness ({t}")</button>
                        </div>
                      );
                    })()}
                  </div>

                  {innerDimensions && (
                    <div className="p-4 bg-blue-50 border border-blue-200 rounded-xl">
                      <div className="text-[10px] font-bold text-blue-800 uppercase tracking-wider mb-1">Calculated Inner Dimensions</div>
                      <div className="text-xl font-black text-blue-900">
                        {Math.floor(innerDimensions.h / 12)}ft {Math.round(innerDimensions.h % 12)}in 
                        <span className="mx-2 text-blue-400 font-medium">×</span> 
                        {Math.floor(innerDimensions.w / 12)}ft {Math.round(innerDimensions.w % 12)}in
                      </div>
                    </div>
                  )}

                  <div className="flex items-center justify-between pt-2">
                    <h4 className="font-bold text-gray-800 text-sm">Exclude Bottom Piece?</h4>
                    <button 
                      onClick={() => setExcludeBottomPiece(!excludeBottomPiece)}
                      className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors border-2 ${excludeBottomPiece ? 'bg-gray-900 border-gray-900' : 'bg-gray-200 border-gray-300'}`}
                    >
                      <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${excludeBottomPiece ? 'translate-x-5' : 'translate-x-1'}`} />
                    </button>
                  </div>
                </div>
              </div>

              <div className="bg-gray-50 p-4 md:p-5 rounded-xl border-2 border-gray-900 space-y-4 shadow-sm">
                <div className="flex items-center justify-between">
                  <h3 className="font-bold text-gray-900 flex items-center gap-2">
                    <Settings2 className="w-4 h-4 text-gray-900" />
                    Border Frame
                  </h3>
                  <button 
                    onClick={() => setHasBorder(!hasBorder)}
                    className={`relative inline-flex h-7 w-12 items-center rounded-full transition-colors border-2 ${hasBorder ? 'bg-gray-900 border-gray-900' : 'bg-gray-200 border-gray-300'}`}
                  >
                    <span className={`inline-block h-5 w-5 transform rounded-full bg-white transition-transform ${hasBorder ? 'translate-x-5' : 'translate-x-1'}`} />
                  </button>
                </div>

                {hasBorder && (
                  <div className="space-y-5 pt-4 border-t border-gray-200">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                      <div>
                        <label className="block text-xs font-bold text-gray-600 mb-2 uppercase tracking-wide">Thickness (W x T)</label>
                        <div className="flex gap-2 flex-wrap">
                          {['4x1.5', '3x1.5', 'custom'].map(opt => (
                            <button
                              key={opt}
                              onClick={() => setBorderThicknessOption(opt)}
                              className={`px-4 py-2 rounded-lg text-sm font-bold border-2 transition-colors ${
                                borderThicknessOption === opt 
                                  ? 'bg-gray-900 border-gray-900 text-white shadow-sm' 
                                  : 'bg-white border-gray-200 text-gray-500 hover:border-gray-300 hover:bg-gray-50'
                              }`}
                            >
                              {opt === 'custom' ? 'Custom' : opt}
                            </button>
                          ))}
                        </div>
                        {borderThicknessOption === 'custom' && (
                          <div className="flex gap-2 mt-3">
                            <UnitInput 
                              value={borderCustomW} 
                              onChange={setBorderCustomW} 
                              unit={borderCustomWUnit} 
                              onUnitChange={setBorderCustomWUnit} 
                              placeholder="W" 
                            />
                            <span className="self-center text-gray-400 font-bold">x</span>
                            <UnitInput 
                              value={borderCustomT} 
                              onChange={setBorderCustomT} 
                              unit={borderCustomTUnit} 
                              onUnitChange={setBorderCustomTUnit} 
                              placeholder="T" 
                            />
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="pt-4 border-t border-gray-200">
                      <div className="flex items-center justify-between mb-4">
                        <h4 className="font-bold text-gray-800 text-sm">Replace Head with Arch?</h4>
                        <button 
                          onClick={() => setHasArch(!hasArch)}
                          className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors border-2 ${hasArch ? 'bg-gray-900 border-gray-900' : 'bg-gray-200 border-gray-300'}`}
                        >
                          <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${hasArch ? 'translate-x-5' : 'translate-x-1'}`} />
                        </button>
                      </div>
                      
                      {hasArch && (
                        <div className="grid grid-cols-1 gap-3">
                          <UnitInput 
                            label="Arch Height" 
                            value={archHeight} 
                            onChange={setArchHeight} 
                            unit={archHeightUnit} 
                            onUnitChange={setArchHeightUnit} 
                            placeholder="1" 
                          />
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
              
              <div className="mt-4 border-2 border-gray-900 rounded-xl overflow-hidden shadow-sm">
                <div className="bg-gray-900 px-4 py-2.5 text-xs font-bold text-white uppercase tracking-wide border-b-2 border-gray-900">
                  Computed Blocks Breakdown
                </div>
                {inventoryError ? (
                  <div className="px-4 py-4 text-sm font-bold text-red-600 bg-red-50 text-center border-b border-red-100">
                    ⚠ {inventoryError}
                  </div>
                ) : (
                  <div className="divide-y divide-gray-100 bg-white">
                    {computedBlocks.map(b => (
                       <div key={b.id} className="px-4 py-3 flex justify-between text-sm">
                         <span className="text-gray-600 font-medium">{b.name}</span>
                         <span className="text-gray-900 font-bold bg-gray-50 px-2 py-0.5 rounded">
                           {b.l}{b.lu} x {b.w}{b.wu} x {b.t}{b.tu}
                         </span>
                       </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {/* Column Headers */}
              <div className="flex items-center gap-1.5 sm:gap-3 px-1 text-[11px] sm:text-xs font-bold text-gray-500 uppercase tracking-wider">
                <div className="flex-1 min-w-0">Length</div>
                <div className="flex-1 min-w-0">Width</div>
                <div className="flex-1 min-w-0">Thickness</div>
                <div className="w-14 sm:w-16 shrink-0 text-center">Pcs</div>
                <div className="w-7 sm:w-8 shrink-0"></div>
              </div>

              {/* Clean Rows (no block headers, no borders, highlighted in color on focus) */}
              <div className="space-y-1.5">
                {blocks.map((block) => (
                  <div key={block.id} className="flex items-center gap-1.5 sm:gap-3 py-1 px-1 rounded-xl transition-colors focus-within:bg-blue-50/40">
                    <div className="flex-1 min-w-0">
                      <UnitInput 
                        value={block.l} 
                        onChange={(v) => updateBlock(block.id, 'l', v)} 
                        unit={block.lu} 
                        onUnitChange={(u) => updateBlock(block.id, 'lu', u)} 
                        placeholder="0"
                      />
                    </div>
                    <div className="flex-1 min-w-0">
                      <UnitInput 
                        value={block.w} 
                        onChange={(v) => updateBlock(block.id, 'w', v)} 
                        unit={block.wu} 
                        onUnitChange={(u) => updateBlock(block.id, 'wu', u)} 
                        placeholder="0"
                      />
                    </div>
                    <div className="flex-1 min-w-0">
                      <UnitInput 
                        value={block.t} 
                        onChange={(v) => updateBlock(block.id, 't', v)} 
                        unit={block.tu} 
                        onUnitChange={(u) => updateBlock(block.id, 'tu', u)} 
                        placeholder="0"
                      />
                    </div>
                    <div className="w-14 sm:w-16 shrink-0">
                      <input 
                        type="number" 
                        min="1"
                        step="1"
                        value={block.pcs !== undefined ? block.pcs : '1'} 
                        onChange={(e) => updateBlock(block.id, 'pcs', e.target.value)} 
                        className="input-field text-center font-bold text-xs sm:text-sm px-1 sm:px-2 focus:bg-blue-50/90 focus:border-blue-600 focus:ring-2 focus:ring-blue-500/30" 
                        placeholder="1" 
                      />
                    </div>
                    <div className="w-7 sm:w-8 shrink-0 flex justify-center">
                      <button 
                        type="button"
                        onClick={() => removeBlock(block.id)} 
                        className="text-gray-400 hover:text-red-600 p-1.5 hover:bg-red-50 rounded-lg transition-colors"
                        title="Remove Piece"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
              
              <button 
                type="button"
                onClick={addBlock}
                className="mt-3 w-full flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs sm:text-sm font-bold text-gray-600 border-2 border-dashed border-gray-300 hover:border-gray-900 hover:text-gray-900 rounded-xl transition-colors uppercase tracking-widest bg-gray-50/50 hover:bg-gray-100/50"
              >
                <Plus className="w-4 h-4" />
                Add Block
              </button>
            </div>
          )}
          
          <div className="mt-5 bg-gray-900 text-white p-4 rounded-xl flex justify-between items-center shadow-md">
            <div className="flex flex-col">
              <span className="font-medium text-gray-300 text-xs sm:text-sm">Total Volume:</span>
              {activeTemplate !== 'door_frame' && (
                <span className="text-[11px] text-gray-400 font-normal">
                  {blocks.reduce((acc, b) => acc + (parseFloat(b.pcs) || 1), 0)} total pieces
                </span>
              )}
            </div>
            <span className="font-black text-xl">{totalCft.toFixed(2)} CFT</span>
          </div>
        </section>

        <section className="bg-white p-4 md:p-6 border-b-[8px] border-gray-900">
          <div className="flex justify-between items-center mb-4">
            <h2 className="text-lg font-bold text-gray-900 uppercase tracking-wider">4. Lumpsum</h2>
            <button 
              onClick={addLabourItem}
              className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-bold text-white bg-gray-900 hover:bg-gray-800 rounded-md transition-colors"
            >
              <Plus className="w-4 h-4" />
              Add Custom Row
            </button>
          </div>
          
          {/* Column Headers */}
          <div className="flex items-center gap-2 md:gap-4 px-2 mb-1 text-[11px] sm:text-xs font-bold text-gray-500 uppercase tracking-wider">
            <div className="flex-1 min-w-0">Description</div>
            <div className="w-24 md:w-32">Amount (₹)</div>
            <div className="w-8 md:w-10 shrink-0"></div>
          </div>

          <div className="space-y-1.5">
            <div className="flex gap-2 md:gap-4 items-center py-1 px-2 rounded-xl transition-colors focus-within:bg-blue-50/40">
              <div className="flex-1 min-w-0">
                <div className="text-sm font-bold text-gray-800">Fitting Labour</div>
              </div>
              <div className="w-24 md:w-32">
                <input 
                  type="number" 
                  value={fittingLabour} 
                  onChange={(e) => setFittingLabour(e.target.value)}
                  className="input-field text-sm" 
                  placeholder="0"
                />
              </div>
              <div className="w-8 md:w-10 shrink-0"></div>
            </div>

            {hasCarving && (
              <div className="flex gap-2 md:gap-4 items-center py-1 px-2 rounded-xl transition-colors">
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-bold text-blue-800 flex items-center gap-2">
                    Finishing Labour 
                    <span className="text-[10px] bg-blue-100 text-blue-800 px-2 py-0.5 rounded-full hidden md:inline-block">30% of Carving</span>
                  </div>
                </div>
                <div className="w-24 md:w-32">
                  <div className="text-sm font-bold text-blue-900 px-3 py-1.5">
                    ₹{finishingLabour.toFixed(2)}
                  </div>
                </div>
                <div className="w-8 md:w-10 shrink-0"></div>
              </div>
            )}

            {labourItems.map((item) => (
              <div key={item.id} className="flex gap-2 md:gap-4 items-center py-1 px-2 rounded-xl transition-colors focus-within:bg-blue-50/40">
                <div className="flex-1 min-w-0">
                  <input 
                    type="text" 
                    value={item.desc} 
                    onChange={(e) => updateLabourItem(item.id, 'desc', e.target.value)}
                    className="input-field text-sm" 
                    placeholder="e.g. Making / Polishing..."
                  />
                </div>
                <div className="w-24 md:w-32">
                  <input 
                    type="number" 
                    value={item.amount} 
                    onChange={(e) => updateLabourItem(item.id, 'amount', e.target.value)}
                    className="input-field text-sm" 
                    placeholder="0"
                  />
                </div>
                <div className="w-8 md:w-10 shrink-0 flex justify-center">
                  <button 
                    onClick={() => removeLabourItem(item.id)} 
                    className="text-gray-400 hover:text-red-600 p-1.5 hover:bg-red-50 rounded-lg transition-colors"
                    title="Remove Item"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="mt-5 flex justify-end items-center text-sm text-gray-600 font-bold px-2">
            Total Lumpsum: <span className="ml-3 font-black text-xl text-gray-900">₹{totalLabour.toFixed(2)}</span>
          </div>
        </section>

        <section className="bg-white p-4 md:p-6 border-b-[8px] border-gray-900 last:border-b-0">
          <div className="flex justify-between items-center mb-4">
            <h2 className="text-lg font-bold text-gray-900 uppercase tracking-wider flex items-center gap-4">
              5. Carving Area
              <button 
                onClick={() => {
                  if (!hasBorder) setHasCarving(!hasCarving);
                }}
                className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none ${hasBorder ? 'opacity-50 cursor-not-allowed ' : ''}${hasCarving ? 'bg-gray-900' : 'bg-gray-300'}`}
              >
                <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${hasCarving ? 'translate-x-6' : 'translate-x-1'}`} />
              </button>
            </h2>
          </div>

          {hasCarving && (
            <>
              <div className="mb-6 bg-gray-50 p-4 md:p-5 rounded-xl border-2 border-gray-900 shadow-sm">
                <label className="block text-xs font-bold text-gray-600 mb-2 uppercase tracking-wide">Carving Rate per sq.in</label>
                <div className="flex gap-2 flex-wrap">
                  {['5', '3.5', 'custom'].map(opt => (
                    <button
                      key={opt}
                      onClick={() => setCarvingRateOption(opt)}
                      className={`px-4 py-2 rounded-lg text-sm font-bold border-2 transition-colors ${
                        carvingRateOption === opt 
                          ? 'bg-gray-900 border-gray-900 text-white shadow-sm' 
                          : 'bg-white border-gray-200 text-gray-500 hover:border-gray-300 hover:bg-gray-50'
                      }`}
                    >
                      {opt === 'custom' ? 'Custom' : `₹${opt}`}
                    </button>
                  ))}
                </div>
                {carvingRateOption === 'custom' && (
                  <input 
                    type="number" 
                    value={carvingRate} 
                    onChange={(e) => setCarvingRate(e.target.value)}
                    className="input-field max-w-[200px] mt-4" 
                    placeholder="Enter rate (₹)"
                  />
                )}
              </div>

              <div className="space-y-4">
                {activeTemplate === 'door_frame' ? (
                  <div className="border-2 border-gray-900 rounded-xl overflow-hidden shadow-sm">
                    <div className="bg-gray-900 px-4 py-2.5 text-xs font-bold text-white uppercase tracking-wide border-b-2 border-gray-900 flex justify-between items-center">
                      <span>Computed Carving Blocks</span>
                      <span className="text-xs font-black text-white">{totalCarvingArea.toFixed(0)} sq.in</span>
                    </div>
                    <div className="divide-y divide-gray-100 bg-white">
                      {computedCarvingBlocks.map((block, idx) => (
                        <div key={idx} className="px-4 py-3 flex justify-between items-center text-sm">
                          <span className="text-gray-700 font-medium">{block.name}</span>
                          <div className="text-right flex items-center gap-3">
                            <span className="text-xs text-gray-500 font-medium">{block.l.toFixed(1)}" L × {block.w.toFixed(1)}" W</span>
                            <span className="text-gray-900 font-bold bg-gray-50 px-2 py-0.5 rounded">{block.area.toFixed(0)} sq.in</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {/* Column Headers */}
                    <div className="flex items-center gap-1.5 sm:gap-3 px-1 text-[11px] sm:text-xs font-bold text-gray-500 uppercase tracking-wider">
                      <div className="flex-1 min-w-0">Length</div>
                      <div className="flex-1 min-w-0">Width</div>
                      <div className="w-14 sm:w-16 shrink-0 text-center">Pcs</div>
                      <div className="w-7 sm:w-8 shrink-0"></div>
                    </div>

                    {/* Clean Rows (no block headers, no borders, highlighted in color on focus) */}
                    <div className="space-y-1.5">
                      {carvings.map((carving) => (
                        <div key={carving.id} className="flex items-center gap-1.5 sm:gap-3 py-1 px-1 rounded-xl transition-colors focus-within:bg-blue-50/40">
                          <div className="flex-1 min-w-0">
                            <UnitInput 
                              value={carving.l} 
                              onChange={(v) => updateCarving(carving.id, 'l', v)} 
                              unit={carving.lu} 
                              onUnitChange={(u) => updateCarving(carving.id, 'lu', u)} 
                              placeholder="0"
                            />
                          </div>
                          <div className="flex-1 min-w-0">
                            <UnitInput 
                              value={carving.w} 
                              onChange={(v) => updateCarving(carving.id, 'w', v)} 
                              unit={carving.wu} 
                              onUnitChange={(u) => updateCarving(carving.id, 'wu', u)} 
                              placeholder="0"
                            />
                          </div>
                          <div className="w-14 sm:w-16 shrink-0">
                            <input 
                              type="number" 
                              value={carving.pcs !== undefined ? carving.pcs : 1} 
                              onChange={(e) => updateCarving(carving.id, 'pcs', e.target.value)} 
                              className="input-field text-center py-2 px-1 text-sm font-semibold"
                              placeholder="1"
                              min="1"
                            />
                          </div>
                          <div className="w-7 sm:w-8 shrink-0 flex justify-center">
                            <button 
                              onClick={() => removeCarving(carving.id)} 
                              disabled={carvings.length <= 1}
                              className={`text-gray-400 hover:text-red-600 p-1.5 hover:bg-red-50 rounded-lg transition-colors ${carvings.length <= 1 ? 'opacity-30 cursor-not-allowed hover:bg-transparent hover:text-gray-400' : ''}`}
                              title="Remove Area"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>

                    <button 
                      onClick={addCarving}
                      className="mt-2 w-full flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-bold text-gray-600 border border-dashed border-gray-300 hover:border-gray-900 hover:text-gray-900 rounded-xl transition-colors uppercase tracking-wider bg-gray-50/50 hover:bg-gray-50"
                    >
                      <Plus className="w-4 h-4" />
                      Add Carving Area
                    </button>
                  </div>
                )}
              </div>

              {(activeTemplate === 'door_frame' || carvings.length > 0) && (
                <div className="mt-5 bg-gray-100 p-4 rounded-xl flex flex-col gap-2 border border-gray-200">
                  <div className="flex justify-between items-center text-gray-600 font-medium text-sm">
                    <span>Total Carving Area:</span>
                    <span className="text-gray-900 font-bold">{totalCarvingArea.toFixed(0)} sq.in</span>
                  </div>
                  {totalCarvingCost > 0 && (
                    <div className="flex justify-between items-center text-gray-900 font-bold pt-2 border-t border-gray-200">
                      <span>Carving Cost:</span>
                      <span className="text-lg">₹{totalCarvingCost.toFixed(2)}</span>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </section>

        {/* 6. Estimate Notes */}
        <section className="bg-white p-4 md:p-6 border-b-[8px] border-gray-900 last:border-b-0">
          <div className="flex justify-between items-center mb-3">
            <h2 className="text-lg font-bold text-gray-900 uppercase tracking-wider flex items-center gap-2">
              <FileText className="w-5 h-5 text-gray-700" />
              <span>6. Estimate Notes & Instructions</span>
            </h2>
          </div>
          <textarea
            rows={3}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Add special notes, specifications, site measurements, customer preferences, or negotiation details to this estimate copy..."
            className="w-full p-3 text-sm bg-gray-50 border-2 border-gray-200 rounded-xl focus:border-gray-900 focus:bg-white focus:outline-none transition-colors text-gray-900 placeholder:text-gray-400 resize-y"
          />
        </section>
      </div>

      <div className="fixed bottom-0 left-0 md:left-64 right-0 bg-gray-900 border-t-2 border-black p-2.5 shadow-[0_-4px_10px_rgba(0,0,0,0.2)] z-50">
        <div className="max-w-4xl mx-auto flex items-center justify-between gap-2 px-2 sm:px-4 md:px-0">
          <div className="flex gap-3 overflow-x-auto text-[10px] text-gray-400 font-medium uppercase tracking-wider">
            <div className="flex flex-col">
              <span>Wood</span>
              <span className="font-bold text-white text-xs">₹{woodCost.toFixed(0)}</span>
            </div>
            <div className="flex flex-col border-l border-gray-700 pl-3">
              <span>Labour</span>
              <span className="font-bold text-white text-xs">₹{totalLabour.toFixed(0)}</span>
            </div>
            {totalCarvingCost > 0 && (
              <div className="flex flex-col border-l border-gray-700 pl-3">
                <span>Carve</span>
                <span className="font-bold text-white text-xs">₹{totalCarvingCost.toFixed(0)}</span>
              </div>
            )}
            <div className="flex flex-col border-l border-gray-700 pl-3">
              <span>Margin</span>
              <span className="font-bold text-amber-400 text-xs">₹{profitMargin.toFixed(0)}</span>
            </div>
          </div>
          <div className="flex items-center gap-2 sm:gap-3">
            <div className="flex flex-col text-right">
              <span className="text-[10px] font-bold text-gray-400 uppercase tracking-widest hidden sm:inline">Calculated Est.</span>
              <span className="text-lg md:text-2xl font-black text-white leading-none">₹{finalCost.toFixed(0)}</span>
            </div>
            {(returnToOrder || returnToProduct) && (
              <div className="flex items-center gap-1 bg-gray-800 border border-gray-700 px-2 py-1 rounded-lg">
                <span className="text-[10px] text-amber-400 font-bold uppercase">Quote: ₹</span>
                <input
                  type="number"
                  value={quoteAmount}
                  onChange={(e) => setQuoteAmount(e.target.value)}
                  placeholder={Math.round(finalCost).toString()}
                  className="w-16 sm:w-20 text-right font-black text-xs text-white focus:outline-none bg-transparent"
                  title="Customer Quote (Price quoted to customer)"
                />
              </div>
            )}
            {returnToProduct && (
              <button
                onClick={applyToProduct}
                disabled={isSaving || !woodsReady}
                className="px-3 sm:px-4 py-1.5 bg-amber-400 hover:bg-amber-500 text-gray-950 font-black rounded-lg text-xs uppercase tracking-wider flex items-center gap-1 shadow-md transition-all cursor-pointer disabled:opacity-50"
              >
                {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                <span>Attach</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {isWoodModalVisible && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] flex flex-col border-4 border-gray-900">
            <div className="flex justify-between items-center p-5 border-b-4 border-gray-900 bg-gray-50">
              <h3 className="text-xl font-black text-gray-900 uppercase tracking-wider">Manage Wood Types</h3>
              <button onClick={() => setWoodModalVisible(false)} className="text-gray-500 hover:text-black bg-white p-1 rounded border border-gray-300 shadow-sm">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto flex-1">
              <div className="flex text-xs font-black text-gray-500 mb-3 px-1 uppercase tracking-widest">
                <div className="flex-[2]">WOOD NAME</div>
                <div className="flex-[1.5] ml-2">PRICE/CFT</div>
                <div className="w-10"></div>
              </div>
              
              <div className="space-y-3">
                {woodTypes.map(wood => (
                  <div key={wood.id} className="flex gap-2 items-center bg-gray-50 p-2 rounded-xl border border-gray-200">
                    <input 
                      className={`input-field flex-[2] text-sm font-bold ${wood.isSeeded ? 'bg-gray-200 text-gray-500 cursor-not-allowed' : ''}`}
                      value={wood.name}
                      onChange={(e) => updateWoodTypeLocal(wood.id, 'name', e.target.value)}
                      onBlur={() => saveWoodType(wood.id)}
                      placeholder="Name"
                      disabled={wood.isSeeded}
                    />
                    <input 
                      className="input-field flex-[1.5] text-sm font-bold"
                      type="number"
                      value={wood.price}
                      onChange={(e) => updateWoodTypeLocal(wood.id, 'price', e.target.value)}
                      onBlur={() => saveWoodType(wood.id)}
                      placeholder="Price"
                    />
                    <div className="w-10 flex items-center justify-center">
                    </div>
                  </div>
                ))}
              </div>

              <button 
                onClick={addWoodType}
                className="mt-6 w-full flex items-center justify-center gap-2 py-3 border-4 border-dashed border-gray-300 rounded-xl text-gray-500 font-bold hover:border-gray-900 hover:text-gray-900 transition-colors uppercase tracking-wider"
              >
                <Plus className="w-5 h-5" />
                Add New Wood Type
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Save Modal */}
      {saveModalVisible && (
        <div className="fixed inset-0 bg-black/60 z-[100] flex items-center justify-center p-4 backdrop-blur-sm">
          <div className="bg-white w-full max-w-sm rounded-2xl shadow-2xl border-4 border-gray-900 overflow-hidden flex flex-col">
            <div className="flex justify-between items-center p-4 border-b-2 border-gray-100 bg-gray-50">
              <h3 className="font-bold text-gray-900 text-lg uppercase tracking-wide">Save Estimate</h3>
              <button onClick={() => setSaveModalVisible(false)} className="text-gray-400 hover:text-gray-900 transition-colors">
                <X className="w-6 h-6" />
              </button>
            </div>
            <div className="p-5 flex flex-col gap-4">
              <div>
                <label className="block text-xs font-bold text-gray-600 mb-2 uppercase tracking-wide">Estimate Name</label>
                <input 
                  type="text" 
                  value={saveEstimateName} 
                  onChange={(e) => setSaveEstimateName(e.target.value)}
                  className="input-field w-full text-base" 
                  placeholder="e.g. Master Bedroom Door"
                  autoFocus
                />
              </div>
              {editingEstimateId ? (
                <div className="flex flex-col gap-2">
                  <button 
                    onClick={updateExistingEstimate}
                    disabled={!saveEstimateName.trim() || isSaving}
                    className="w-full py-3 bg-blue-600 text-white font-bold rounded-xl flex items-center justify-center gap-2 hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                  >
                    {isSaving ? <Loader2 className="w-5 h-5 animate-spin" /> : <Save className="w-5 h-5" />}
                    {isSaving ? 'Updating...' : 'Update Existing Product'}
                  </button>
                  <button 
                    onClick={saveEstimate}
                    disabled={!saveEstimateName.trim() || isSaving}
                    className="w-full py-2.5 bg-gray-100 text-gray-800 font-bold rounded-xl flex items-center justify-center gap-2 hover:bg-gray-200 disabled:opacity-50 disabled:cursor-not-allowed transition-colors text-sm"
                  >
                    Save as New Copy
                  </button>
                </div>
              ) : (
                <button 
                  onClick={saveEstimate}
                  disabled={!saveEstimateName.trim() || isSaving}
                  className="w-full py-3 bg-gray-900 text-white font-bold rounded-xl flex items-center justify-center gap-2 hover:bg-gray-800 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                >
                  {isSaving ? <Loader2 className="w-5 h-5 animate-spin" /> : <Save className="w-5 h-5" />}
                  {isSaving ? 'Saving...' : 'Save Configuration'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Load Modal */}
      {loadModalVisible && (
        <div className="fixed inset-0 bg-black/60 z-[100] flex items-center justify-center p-4 backdrop-blur-sm">
          <div className="bg-white w-full max-w-lg rounded-2xl shadow-2xl border-4 border-gray-900 overflow-hidden flex flex-col max-h-[80vh]">
            <div className="flex justify-between items-center p-4 border-b-2 border-gray-100 bg-gray-50 shrink-0">
              <h3 className="font-bold text-gray-900 text-lg uppercase tracking-wide">Load Saved Estimate</h3>
              <button onClick={() => setLoadModalVisible(false)} className="text-gray-400 hover:text-gray-900 transition-colors">
                <X className="w-6 h-6" />
              </button>
            </div>
            <div className="p-4 overflow-y-auto flex-1 bg-gray-50/50">
              {isLoadingEstimates ? (
                <div className="flex flex-col items-center justify-center py-10 text-gray-400">
                  <Loader2 className="w-8 h-8 animate-spin mb-3" />
                  <p className="font-medium">Loading saved estimates...</p>
                </div>
              ) : savedEstimates.length === 0 ? (
                <div className="text-center py-10 text-gray-500 font-medium">
                  No saved estimates found.
                </div>
              ) : (
                <div className="space-y-3">
                  {savedEstimates.map(est => (
                    <div key={est.id} className="bg-white border-2 border-gray-200 rounded-xl p-4 flex justify-between items-center hover:border-gray-900 transition-colors cursor-pointer group" onClick={() => loadEstimate(est)}>
                      <div>
                        <div className="font-bold text-gray-900 text-lg group-hover:text-blue-700 transition-colors">{est.name}</div>
                        <div className="text-sm font-medium text-gray-500 mt-1">₹{est.totalCost}</div>
                      </div>
                      <button 
                        onClick={(e) => { e.stopPropagation(); deleteSavedEstimate(est.id); }}
                        className="w-10 h-10 flex items-center justify-center rounded-lg border-2 border-gray-100 text-gray-400 hover:border-red-200 hover:bg-red-50 hover:text-red-600 transition-colors"
                        title="Delete saved estimate"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
