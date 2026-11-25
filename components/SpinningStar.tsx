import { FaStar } from "react-icons/fa";

/** A small rotating star shown next to the text while something is being generated. Stops for reduced-motion users. */
export default function SpinningStar({ className = "" }: { className?: string }) {
  return <FaStar aria-hidden className={`inline-block shrink-0 animate-spin motion-reduce:animate-none ${className}`} style={{ animationDuration: "1.4s" }} />;
}
