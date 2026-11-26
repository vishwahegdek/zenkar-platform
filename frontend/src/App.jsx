import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import Layout from './components/Layout';
import OrdersList from './pages/OrdersList';
import OrderDetails from './pages/OrderDetails';
import OrderForm from './pages/OrderForm';
import ProductsList from './pages/ProductsList';
import ProductForm from './pages/ProductForm';
import PurchasesList from './pages/PurchasesList';
import PurchaseForm from './pages/PurchaseForm';
import CustomersList from './pages/CustomersList';
import CustomerForm from './pages/CustomerForm';
import ExpensesBook from './pages/ExpensesBook';
import ExpenseAnalytics from './pages/ExpenseAnalytics';
import ExpenseForm from './pages/ExpenseForm';
import ManageExpenses from './pages/ManageExpenses';
import ContactsManager from './pages/ContactsManager';
import Home from './pages/Home';

import ProductionPage from './pages/ProductionPage';
import LabourLayout from './pages/Labour/LabourLayout';
import LabourEntry from './pages/Labour/LabourEntry';
import LabourManage from './pages/Labour/LabourManage';
import LabourReport from './pages/Labour/LabourReport';
import LabourSettlements from './pages/Labour/LabourSettlements';
import LabourAnalytics from './pages/Labour/LabourAnalytics';
import LabourFingerprint from './pages/Labour/LabourFingerprint';
import QuickSale from './pages/QuickSale';
import WoodEstimator from './pages/WoodEstimator';
import CustomProducts from './pages/CustomProducts';
import BalanceInitializer from './pages/BalanceInitializer';
import Login from './pages/Login';
import CashflowDashboard from './pages/CashflowDashboard';

import AdminDashboard from './pages/AdminDashboard';
import LedgerDashboard from './pages/LedgerDashboard';
import LedgerAccounts from './pages/LedgerAccounts';
import BalanceSheet from './pages/BalanceSheet';
import IncomeStatement from './pages/IncomeStatement';
import Settings from './pages/Settings';
import JournalEntryForm from './pages/JournalEntryForm';
import SalesDashboard from './pages/SalesDashboard';
import { AuthProvider, useAuth } from './context/AuthContext';
import ErrorBoundary from './components/ErrorBoundary';

const queryClient = new QueryClient();

function RequireAuth({ children }) {
  const { user } = useAuth();
  const location = useLocation();

  if (!user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return children;
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <ErrorBoundary>
          <BrowserRouter>
            <Routes>
            <Route path="/login" element={<Login />} />
            
            <Route path="/" element={
              <RequireAuth>
                <Layout />
              </RequireAuth>
            }>
              <Route index element={<Home />} />
              <Route path="dashboard" element={<CashflowDashboard />} />
              <Route path="sales" element={<SalesDashboard />} />

              <Route path="orders" element={<OrdersList />} />
              <Route path="quick-sale" element={<QuickSale />} />
              <Route path="wood-estimator" element={<WoodEstimator />} />
              <Route path="custom-products" element={<CustomProducts />} />
              <Route path="orders/new" element={<OrderForm />} />
              <Route path="orders/:id" element={<OrderDetails />} />
              <Route path="orders/:id/edit" element={<OrderForm />} />
              
              <Route path="production" element={<ProductionPage />} />
              
              <Route path="products" element={<ProductsList />} />
              <Route path="products/new" element={<ProductForm />} />
              <Route path="products/:id/edit" element={<ProductForm />} />

              <Route path="purchases" element={<PurchasesList />} />
              <Route path="purchases/new" element={<PurchaseForm />} />
              <Route path="purchases/:id/edit" element={<PurchaseForm />} />
              <Route path="customers" element={<CustomersList />} />
              <Route path="customers/new" element={<CustomerForm />} />
              <Route path="customers/:id/edit" element={<CustomerForm />} />
              


              <Route path="expenses" element={<ExpensesBook />} />
              <Route path="expenses/analytics" element={<ExpenseAnalytics />} />
              <Route path="expenses/new" element={<ExpenseForm />} />
              <Route path="expenses/manage" element={<ManageExpenses />} />
              <Route path="expenses/:id/edit" element={<ExpenseForm />} />



              <Route path="contacts" element={<ContactsManager />} />

              <Route path="contacts" element={<ContactsManager />} />

              <Route path="ledger" element={<LedgerDashboard />} />
              <Route path="ledger/journal/new" element={<JournalEntryForm />} />
              <Route path="ledger-accounts" element={<LedgerAccounts />} />
              <Route path="balance-sheet" element={<BalanceSheet />} />
              <Route path="income-statement" element={<IncomeStatement />} />
              <Route path="admin/initialize-balances" element={<BalanceInitializer />} />
              <Route path="labour" element={<LabourLayout />}>
                <Route index element={<Navigate to="daily" replace />} />
                <Route path="daily" element={<LabourEntry />} />
                <Route path="manage" element={<LabourManage />} />
                <Route path="report" element={<LabourReport />} />
                <Route path="settlements" element={<LabourSettlements />} />
                <Route path="analytics" element={<LabourAnalytics />} />
                <Route path="fingerprint" element={<LabourFingerprint />} />
              </Route>
              
              <Route path="admin" element={<AdminDashboard />} />
              <Route path="settings" element={<Settings />} />

              <Route path="*" element={<div>Not Found</div>} />
            </Route>
          </Routes>
        </BrowserRouter>
        </ErrorBoundary>
      </AuthProvider>
    </QueryClientProvider>
  );
}

export default App;
