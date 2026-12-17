import { useEffect } from "react";
import { useNavigate } from "react-router-dom";

const Index = () => {
  const navigate = useNavigate();
  useEffect(() => {
    navigate("/app/accueil", { replace: true });
  }, [navigate]);
  return null;
};

export default Index;
