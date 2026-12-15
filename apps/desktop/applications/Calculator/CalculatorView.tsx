import { WindowProps } from "@/components/WindowManagement/WindowCompositor";
import styles from './CalculatorView.module.css';

export default function CalculatorApplicationView(props: WindowProps) {
  const { application } = props

  

  return (
    <div className={styles['calculator']}>
    <div className={styles['content-screen']}>
      <div className="content">
        <span className={styles['result-history']}>50 + 50</span>
        <span className={styles['result-current']}>100</span>
      </div>
    </div>
    <div className={styles['keypad']}>
      <div className={styles['row']}>
        <div className={styles['button']}><button>&#8592;</button></div>
        <div className={styles['button']}><button>AC</button></div>
        <div className={styles['button']}><button>%</button></div>
        <div className={styles['button']}><button>&#247;</button></div>
      </div>

      <div className={styles['row']}>
        <div className={styles['button']}><button>7</button></div>
        <div className={styles['button']}><button>8</button></div>
        <div className={styles['button']}><button>9</button></div>
        <div className={styles['button']}><button>&#215;</button></div>
      </div>

      <div className={styles['row']}>
        <div className={styles['button']}><button>4</button></div>
        <div className={styles['button']}><button>5</button></div>
        <div className={styles['button']}><button>6</button></div>
        <div className={styles['button']}><button>-</button></div>
      </div>
      
      <div className={styles['row']}>
        <div className={styles['button']}><button>1</button></div>
        <div className={styles['button']}><button>2</button></div>
        <div className={styles['button']}><button>3</button></div>
        <div className={styles['button']}><button>+</button></div>
      </div>

      <div className={styles['row']}>
        <div className={styles['button']}><button>inv</button></div>
        <div className={styles['button']}><button>0</button></div>
        <div className={styles['button']}><button>,</button></div>
        <div className={styles['button']}><button>=</button></div>
      </div>
    </div>
    </div>
  );
}
