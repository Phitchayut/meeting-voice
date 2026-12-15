import { Button } from "@/components/ui/button";
import { Loader } from "lucide-react";

const LoadingButtonDemo = () => {
  return (
    <Button disabled>
      <Loader className="animate-spin" />
      กำลังบันทึก...
    </Button>
  );
};

export default LoadingButtonDemo;
